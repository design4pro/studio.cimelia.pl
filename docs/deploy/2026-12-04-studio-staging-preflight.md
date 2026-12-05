# Studio staging, step 0d/0f: preflight for P24–P28 and the Y3, Y4, Y5 yes requests (2026-12-04)

Phase: preflight, read-only. Run at about 11:00Z (12:10 CET). Nothing was created, pushed, deployed or set. No `git push` (not even `--dry-run`), no `d1 create`, no `r2 bucket create`, no secret, no commit.
Reads made: `--help` and the installed sources (wrangler 4.170.0 `wrangler-dist/cli.js`, git 2.56.0 `git help push`, gh 2.106.0 `--help`), `git status`/`branch`/`ls-remote`, `gh api` GETs (rulesets, branch protection), `gh run list`, `wrangler d1 list/info`, `wrangler r2 bucket list/info`, `wrangler whoami`, Cloudflare API GETs through the Cloudflare MCP (Access organization, apps, identity providers; `cimelia.pl` DNS for `preview-studio`; zone URL normalization; Workers custom domains; the staging Worker), Cloudflare docs.

Plan: `docs/plans/studio-staging.md` rev 4, §7.1 P24–P28, §9 (order Y3, Y4, Y5 first), §3.7, R8.

## 0. Blockers and order changes (read first)

| # | Finding | Effect |
|---|---|---|
| X1 | **`studio/node_modules` is currently broken for `pnpm exec`.** At 12:09 CET something relinked it: `node_modules/.modules.yaml` now has `virtualStoreDir: ../e2e/.tmp/staging-probe-0d/node_modules/.pnpm` and `node_modules/wrangler` is a symlink into `e2e/.tmp/staging-probe-0d/`. Every `pnpm --dir studio exec wrangler …` now aborts with `ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY` (pnpm wants to reinstall). The likely cause is the tester's P34 install in `studio/e2e/.tmp/staging-probe-0d` (a copy of `studio`, nested inside it). This preflight then called wrangler by its file path instead. | **Blocks Y3 and Y4 as written** (`pnpm --dir studio exec wrangler …`). Before Y3: the tester stops writing under `studio/`, and `pnpm --dir studio install --frozen-lockfile` (local only) restores the links. It also blocks `typecheck`/`test`. I did not repair it, because the tester's probe may still be running. |
| X2 | **R8 cannot be done "before Y1" as worded.** R8 asks to move the uncommitted designer work (33 modified/deleted files, 16 untracked) "to a feature branch cut from `develop`", but `develop` exists only after Y1. Y1 itself does not touch the working tree (it pushes `origin/main`, a remote-tracking ref), so the dirty tree does not stop it. | Order: Y1, then R8 (`git -C studio switch -c <feat-branch> origin/develop`; uncommitted changes come along because `origin/develop` = `main` = `454b6fb`). Or cut the branch from `origin/main` before Y1 (same commit). The chief picks the wording. Not a blocker for step 0f. |
| X3 | **`d1 create` and `r2 bucket create` will offer to edit `wrangler.jsonc`** when run in an interactive terminal (default answer yes), and with no `--env` they patch the **top level, which is production**: a second `d1_databases` entry with binding `cimelia_studio_staging`, or a second `r2_buckets` entry. In a non-interactive shell (no TTY, such as the agent's Bash) the prompt falls back to "no". | Add `--no-update-config` to both commands (or the chief accepts that the deployer runs them from its non-TTY shell). See P25, P26. |
| X4 | **Y13 `rollback --env production` is only correct after step 1.** Today `wrangler.jsonc` has no `env` block. With an unknown `--env production`, wrangler warns and targets the Worker `cimelia-inventory-production`, which does not exist. | Until step 1 ships, a production rollback is `wrangler rollback <id>` with **no** `--env`. After step 1, `--env production` targets `cimelia-inventory` (because `env.production.name` is set). |
| X5 | **P45 differs from the plan's expectation.** The `cimelia.pl` zone has "Normalize incoming URLs" **on** (`scope: incoming`), but the type is **`cloudflare`**, not RFC 3986. The Cloudflare type applies RFC 3986 plus extra steps (docs: "In addition to what is defined in RFC 3986…"). "Normalize URLs to origin" is off. | Defence in depth only (D17), so it is not a blocker. The user still records it at Y5 (read only). §3.7 says "expected on, RFC 3986": the planner should update the text. |
| X6 | **Y5 can and should come before Y14.** `preview-studio.cimelia.pl` has no DNS record today, the Worker `cimelia-inventory-staging` does not exist (404), and the zone's Workers custom domains are only `studio` and `inventory`. Access public-hostname apps need a domain in an active zone (`cimelia.pl` is active), and the docs list no DNS-record prerequisite for a public-hostname app (only for browser-rendered RDP/SSH/VNC). Attaching the custom domain at Y14 creates the DNS record and starts serving at once. | Keep Y5 before Y14 (already the §9 order). Then the hostname is never served without Access. Inside Y5: create "Studio staging" first, then "Studio staging machine paths". |

No other blockers. Account state for Y3 and Y4 is clean: one account (DESIGN4PRO), and neither name exists (§2).

## 1. Probe verdicts P24–P28

| ID | Verdict | Evidence |
|---|---|---|
| P24 | **verified (doc + local read), with conditions.** `git -C studio push origin origin/main:refs/heads/develop` creates `refs/heads/develop` on `origin` at the commit of the local ref `refs/remotes/origin/main`. | `git help push`: `<src>` "can be any arbitrary 'SHA-1 expression'"; `<dst>` "must be the name of a branch…"; the fully qualified `refs/heads/develop` leaves no ambiguity, so the "prepend refs/heads/ if `<src>` resolves to refs/heads/" rule does not matter. Not a force push (no `+`; the remote has no `develop`, so it is a create). Local reads: local `origin/main` = `454b6fbe929525800212bfbbb1765e80c1eec965` = remote `main` (`git ls-remote`, 12:0x CET); remote has no `develop`; no rulesets (`[]`), `main` not protected (404); `ci.yml` runs on `push: [main]` and `pull_request` only, so the push starts no workflow. Not run: `git push --dry-run` (the brief allows only help and source reads). **Conditions:** run `git -C studio fetch origin` right before, and check that `origin/main` is still `454b6fb` (or the SHA the user approves). The dirty tree does not affect the push (X2). |
| P25 | **verified (source).** `wrangler d1 create cimelia-studio-staging` POSTs `/accounts/{id}/d1/database` with `{name}` (plus `primary_location_hint`/`jurisdiction` only if given), then prints the result and a config snippet. It **does not** edit `wrangler.jsonc` when (a) `--no-update-config` is passed, or (b) stdin is not a TTY or `CI` is set (fallback "no"). In an interactive terminal with no flag it **asks** "Would you like Wrangler to add it on your behalf?" with default **yes**, then asks for a binding name (default `cimelia_studio_staging`), and patches the top-level config (no `--env`) by appending the binding. | `cli.js` 120150–120230 (`createD1Database`, handler), 120060–120100 (`createdResourceConfig`: `defaults?.binding ?? defaults?.updateConfig ?? await confirm(…, {defaultValue: true, fallbackValue: false})`), 35939 (`confirm` returns the fallback when `isNonInteractiveOrCI()`), 18379. `d1 create` has no `useConfigRedirectIfAvailable`, so it reads the source `wrangler.jsonc`, not `build/server/wrangler.json` (a build redirect exists today in `studio/.wrangler/deploy/config.json`). An existing name fails with code 7502, "A database with that name already exists"; nothing is created. |
| P26 | **verified (source).** `wrangler r2 bucket create cimelia-studio-staging-images` with no `--location` and no `--jurisdiction` sends no `locationHint` and no `cf-r2-jurisdiction` header, so Cloudflare uses its automatic location and the default jurisdiction. Default storage class `Standard`. The same config-edit prompt as P25 follows (binding default `cimelia_studio_staging_images`). | `cli.js` 98537–98549 (`createR2Bucket`), the handler after the "Create a new R2 bucket" metadata (name check, `Creating bucket '…'...`, `✅ Created bucket '…' with default storage class of Standard.`, then `createdResourceConfig("r2_buckets", …)`). `--help`: "Hints are only honored the first time a bucket name is created". |
| P27 | **verified (source), with X4.** `rollback [version-id]` and `deployments list` take the Worker name from `--name`, else from the **source** config resolved with `--env` (neither command follows the build redirect). Name resolution: an env with no `name` gets `<top-level name>-<env>`, and an env with `name` uses it. After step 1: `--env staging` → `cimelia-inventory-staging`, `--env production` → `cimelia-inventory`, no `--env` → `cimelia-inventory`. Before step 1: `--env production` → `cimelia-inventory-production` with a warning (wrong). `CLOUDFLARE_ENV` in the shell acts like `--env` when `--env` is absent (unset in this shell). | `cli.js` 210618–210665 (rollback: `args.name ?? config.name`; prompts for a message with `--message` as the default; `confirm` "Are you sure…" defaults to yes, and in non-TTY the fallback is **yes**), 210389–210415 (deployments list), 10466 (`args.env ?? getCloudflareEnv()`), 10878 + 10241 (`appendEnvName`), 10496–10505 (unknown env: warning if the config has no `env` block, error if it has one), 119900 (redirect only for commands with `useConfigRedirectIfAvailable`: `versions deploy` and `versions upload` among them, not rollback or deployments list). Note: `rollback` with no `version-id` picks "the latest stable version" itself; Y13 should always name the id. `-y/--yes` exists, but the handler does not read it (the prompts use the TTY fallback). |
| P28 | **partly verified (help); runtime under `GITHUB_TOKEN` stays unverified until AD9.** `gh` reads `GH_TOKEN`, then `GITHUB_TOKEN`, and these take precedence over stored credentials (`gh help environment`). The workflow must export `GH_TOKEN: ${{ github.token }}` (or `GITHUB_TOKEN`) and either check out the repo or set `GH_REPO`. `gh pr list --base main --head develop --state open --json number` is valid (`--head` takes a branch only, no `owner:branch`). `gh pr create --base main --head develop --title … --body-file …` is valid and non-interactive: the help says "Use `--head` to explicitly skip any forking or pushing behavior", and `--title`/`--body-file` skip the prompts. Do not use `gh pr create --dry-run` in CI ("May still push git changes"). `gh pr edit <n> --body-file …` is valid. | `gh pr create/edit/list --help` (gh 2.106.0). **Not verified:** that `pull-requests: write` plus `contents: read` is enough for each call (create also needs the P22 repo setting, Y9), and that `gh pr edit` makes no GraphQL call outside those scopes (older gh versions failed under `GITHUB_TOKEN` because of a projects query). Fallback if AD9 shows that: `gh api -X PATCH repos/{owner}/{repo}/pulls/<n> -F body=@<file>`, which needs only `pull-requests: write`. |

## 2. Read-only pre-checks already run (both names free)

| Check | Command | Result 2026-12-04 ~11:05Z |
|---|---|---|
| Account | `wrangler whoami` | one account, DESIGN4PRO (no account prompt at create) |
| D1 name free | `wrangler d1 info cimelia-studio-staging` | `Couldn't find a D1 DB with name or binding 'cimelia-studio-staging'…` (free); `d1 list --json`: 58 databases, none named `cimelia-studio-staging` |
| R2 name free | `wrangler r2 bucket info cimelia-studio-staging-images` | `The specified bucket does not exist. [code: 10006]` (free); `r2 bucket list --jurisdiction eu`: no `cimelia*` bucket |
| Production placement, for comparison | `wrangler d1 info cimelia-inventory --json`; `wrangler r2 bucket info cimelia-inventory-images` | D1 `running_in_region: EEUR`; R2 `location: EEUR`, Standard |
| `CLOUDFLARE_ENV` | `echo` | unset |

The deployer repeats both pre-checks right before Y3 and Y4 (an earlier create by someone else makes the create fail; nothing is overwritten).

## 3. Yes request Y3: staging D1

**Pre-check (read-only, no yes needed):**
```sh
pnpm --dir studio exec wrangler d1 info cimelia-studio-staging
```
Expected: exit 1, `Couldn't find a D1 DB with name or binding 'cimelia-studio-staging'…`. Any other answer means stop.

**Command for the yes** (§9 plus `--no-update-config`, X3; the chief or user decides on `--location`, see below):
```sh
pnpm --dir studio exec wrangler d1 create cimelia-studio-staging --no-update-config
```
Optional: `--location eeur` to match production (EEUR). Without it, Cloudflare picks a region near the caller (from Poland this is likely EEUR, but not guaranteed). Either way it changes nothing for production.

**Expected output** (wrangler 4.170.0; the banner line comes first):
```
✅ Successfully created DB 'cimelia-studio-staging' in region EEUR
Created your new D1 database.

To access your new D1 Database in your Worker, add the following snippet to your configuration file:
{
  "d1_databases": [
    {
      "binding": "cimelia_studio_staging",
      "database_name": "cimelia-studio-staging",
      "database_id": "<uuid>"
    }
  ]
}
```
No prompt follows, and `git -C studio status --short wrangler.jsonc` stays empty. Possible failures: code 7502 (name exists: stop, report), 7406 (database limit: stop).

**Record for step 1:** `database_id` (UUID), the region. Step 1 uses binding **`DB`** (not the printed `cimelia_studio_staging`) and adds `"migrations_dir": "migrations"`, as in §3.3. Then check with `wrangler d1 info cimelia-studio-staging --json` (read-only): `num_tables` is 0.

**Undo** (only with its own yes, and only while it is empty): `wrangler d1 delete cimelia-studio-staging`. The deployer never runs this without a yes (team rule: no deleting D1).

## 4. Yes request Y4: staging R2

**Pre-check (read-only):**
```sh
pnpm --dir studio exec wrangler r2 bucket info cimelia-studio-staging-images
```
Expected: `The specified bucket does not exist. [code: 10006]`.

**Command for the yes:**
```sh
pnpm --dir studio exec wrangler r2 bucket create cimelia-studio-staging-images --no-update-config
```
Optional: `--location eeur` (production is EEUR). Do not set `--jurisdiction`: production uses the default jurisdiction, and a jurisdiction bucket needs the matching `jurisdiction` key in the binding.

**Expected output:**
```
Creating bucket 'cimelia-studio-staging-images'...
✅ Created bucket 'cimelia-studio-staging-images' with default storage class of Standard.
To access your new R2 Bucket in your Worker, add the following snippet to your configuration file:
{
  "r2_buckets": [
    {
      "bucket_name": "cimelia-studio-staging-images",
      "binding": "cimelia_studio_staging_images"
    }
  ]
}
```
(With `--location eeur`, the message reads `… with location hint eeur and default storage class of Standard.`)

**Record:** the bucket name and its location (`wrangler r2 bucket info cimelia-studio-staging-images`). Step 1 uses binding **`IMAGES`** (§3.3). There is no id to copy.

## 5. Steps for the user, Y5 (Cloudflare dashboard; no agent does these)

Facts read today (read-only): the Zero Trust organization exists, team domain **`design4pro.cloudflareaccess.com`** (it matches T1's `^[a-z0-9-]+\.cloudflareaccess\.com$`). One-time PIN is already an identity provider in the account (the only one). No Access app on any `cimelia.pl` hostname yet. There is no `preview-studio` DNS record and no staging Worker (X6). The account has other Access apps, including Worker-preview apps; none matches `preview-studio.cimelia.pl`.

Dashboard paths are taken from the Cloudflare docs (Nov 2026). Labels may differ slightly.

**A. App 1, "Studio staging"** (do this first)
1. Cloudflare dashboard → **Zero Trust** → **Access controls** → **Applications** → **Create new application** → **Self-hosted and private**.
2. **Add public hostname**: Subdomain `preview-studio`, Domain `cimelia.pl`, Path empty (the whole host).
3. Name: `Studio staging`.
4. **Access policies** → **Create new policy**: name `Studio staging owner`, Action **Allow**, Include → **Emails** → your own email address only. Add nothing else (no "Everyone", no email domain).
5. **Login methods / Identity providers:** turn off "Accept all available identity providers", select only **One-time PIN**. Turn off instant auth to other providers, if shown.
6. **Session Duration** (application Overview): `24 hours` (§3.7: long enough for one OAuth sign-in).
7. Leave "Managed OAuth" (or any OAuth/MCP server option on the app) **off**. Optional: turn off "Show application in App Launcher".
8. **Create**.
9. Read the **AUD tag**: Applications → `Studio staging` → **Edit** → **Additional settings** → **Application Audience (AUD) Tag**. Copy it to the chief for `env.staging.vars.ACCESS_AUD` (step 1). It is not a secret (P41), and it changes only if the app is deleted and created again.

**B. App 2, "Studio staging machine paths"** (Bypass)
1. **Create new application** → **Self-hosted and private** → **Add public hostname** once for each path below, all on `preview-studio` . `cimelia.pl`:
   - `mcp`
   - `.well-known`
   - `api/auth/oauth2/token`
   - `api/auth/oauth2/register`
   - `api/auth/oauth2/revoke`
   - `api/auth/jwks`
   - `robots.txt` (Q4b default; leave it out if you answer Q4b "no")

   Type the path without a leading slash, with no `*` and no query string. A path covers its subpaths, and the more specific app wins over App 1 (P9). Do **not** add `api/auth/oauth2/authorize`, `api/auth/oauth2/userinfo`, `api/auth/mcp`, `login`, `signup`, `oauth/consent` or `images`: these stay behind App 1.
2. Name: `Studio staging machine paths`.
3. Policy: **Create new policy**, name `Bypass MCP client paths`, Action **Bypass**, Include → **Everyone**. This app has no other policy.
4. **Create**. Do not use this app's AUD tag anywhere.
5. Check: the list shows both apps on `preview-studio.cimelia.pl`, and App 2 has exactly the 7 (or 6) paths above. The paths must match `ACCESS_BYPASS_PATHS` (T9).

**C. Read only: URL normalization (P45)**
- Dashboard → `cimelia.pl` zone → **Rules** → **Settings** → **URL Normalization** tab. Record "Normalization type" and "Normalize incoming URLs" (and "Normalize URLs to origin"). Change nothing.
- The API read today shows: type `Cloudflare`, incoming **on**, to origin off (X5). The user confirms it in the dashboard.

**D. What to send back to the chief:** the AUD tag of `Studio staging`; the team domain as shown at Zero Trust → Settings (expected `design4pro.cloudflareaccess.com`; it is also the host of the PIN login page); the session duration set; the two app names and App 2's path list; the URL-normalization values.

**Order and DNS:** Y5 needs no DNS record, and it is better done **before Y14** (X6). Until Y14 the apps do nothing (no record, no Worker). From the moment Y14 attaches the custom domain, Access is already in place. Inside Y5, do A before B. B alone would leave nothing exposed today (there is no DNS), but A first keeps the rule "the host is never without its Allow app". Whether Access actually fires on the Workers Custom Domain is P13, checked at AD1. Whether it adds `Cf-Access-Jwt-Assertion` is P31, checked at AD4. Neither blocks Y5.

## 6. Notes for the chief

- The plan's P24 probe column says "`git push --dry-run`". That command contacts the remote but changes nothing. It was not run because the brief allows only help and source reads. If wanted, the deployer can run it read-only right before Y1: `git -C studio push --dry-run origin origin/main:refs/heads/develop` (expected: `* [new branch] origin/main -> develop`).
- Before Y13 can carry `--env production`, step 1 must be live (X4). The runbook (step 6) should give both forms and say when each applies.
- `rollback` prompts for a message (with `--message` as the default) and for confirmation (default yes). In a non-TTY shell it proceeds with "yes". So the yes for Y13 must come before the command is typed, never during it.
- This file is the deployer's only output for this brief. The plan was not edited.

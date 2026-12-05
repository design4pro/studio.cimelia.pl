# Y12 preflight: release PR #9 into `main` (first production deploy through the pipeline)

Date: 2026-12-04. Phase: preflight, read-only. Author: deployer.
`R` = `design4pro/studio.cimelia.pl`. No merge, approval, re-run, push, commit, wrangler call to Cloudflare or secret command was made. Every fact below comes from read-only `gh` calls, `git` on the local clone after `git fetch`, or the docs named.

**Verdict: ready.** Nothing blocks the merge. One thing to know first: this release also ships the designer phase-3a work (PRs #6 and #7), which is on `main` but has never been deployed (see 4).

## What the user clicks, in order

| Label | Who | Action |
|---|---|---|
| B1 | user | Open https://github.com/design4pro/studio.cimelia.pl/pull/9. Check that the head is still `82da757` (the "Commits" tab ends with "Merge pull request #8"). If `develop` has moved, stop and tell the chief: this preflight no longer applies. |
| B2 | user | Press **Merge pull request** (the merge-commit button; it is the only method the ruleset allows), then **Confirm merge**, signed in as `rafalwolak`. Do not use the "bypass" or admin option if one is shown. The yellow "Some checks haven't completed" state is expected (see 1). This merge is the yes for production (runbook Y12). |
| B3 | nobody | Optional, not needed: approving run `47424116113` (see 1). |
| B4 | deployer, read-only | Watch the run: `gh run list -R design4pro/studio.cimelia.pl --workflow deploy.yml --branch main`, then `gh run view <id> -R … --log` for the `deploy-production` job. |
| B5 | deployer | After-deploy checks (see 5). |
| B6 | user | The "user" rows of 5: AD11, A15/AD8, G19. |
| B7 | deployer, only after its own yes | Rollback (see 6), only if a check fails. |

## 1. PR #9 state

- `OPEN`, base `main`, head `develop`, head SHA `82da7576daebaa19190fe6bccace6bd6ae108807`, author `app/github-actions`, not draft.
- `mergeable: MERGEABLE`, `mergeStateStatus: UNSTABLE`, REST `mergeable_state: "unstable"` (not `"blocked"`), `reviewDecision` empty.
- Check runs on the head SHA (`gh api repos/R/commits/82da757…/check-runs`):

| Check | App | Conclusion | Required on `main` |
|---|---|---|---|
| `check / check` | 15368 | success | yes |
| `build` | 15368 | success | yes |
| `deploy-staging` | 15368 | success | yes |
| `release-pr` | 15368 | success | no |
| `deploy-production` | 15368 | skipped | no |
| GitGuardian Security Checks | 46505 | success | no |

  All three required checks pass, from push run `47422924945`.
- The `pull_request` CI run `47424116113` (`ci.yml`, actor and triggering actor `github-actions[bot]`) is `action_required`. It is **not required**: its check would be named `check`, and `main` requires `check / check`. That run is why the state is `UNSTABLE` and not `CLEAN`.
- Approving it in the UI is **not needed** for the merge. URL, if the user wants it: https://github.com/design4pro/studio.cimelia.pl/actions/runs/47424116113 ("Approve and run", if GitHub offers the button on this private repo; the API route returned 422 at Y10). What it would run: `ci.yml` job `check` (install, typecheck, test) with `permissions: contents: read`, no `environment`, and no `secrets.*` reference. So it reads no environment secret (`CLOUDFLARE_API_TOKEN` lives only in the `staging` and `production` environments) and deploys nothing. The same code already passed `check / check` on the same SHA.

## 2. Does the `main` ruleset block the merge?

Live ruleset `28750310` (read back now) equals `docs/deploy/staging-setup/ruleset-main-y10b.json`: `deletion`, `non_fast_forward`, `pull_request` (`required_approving_review_count: 0`, `allowed_merge_methods: ["merge"]`, `require_extra_approval_for_unattributed_changes: true`), `required_status_checks` (`check / check`, `build`, `deploy-staging`, each `integration_id` 15368, strict off). `rules/branches/main` lists only these four rules, all from 28750310. No bypass actors. Repo: `allow_merge_commit: true`.

- **Unattributed-changes flag: no effect here.** The REST rules docs describe it as: when Copilot opens a pull request with no human collaborator, require one more approving review *if a non-zero approval count is required* ([GitHub REST rules docs](https://docs.github.com/en/rest/repos/rules)). Here the count is 0 and the PR comes from `github-actions[bot]`, not Copilot. Live evidence agrees: `mergeable_state` is `unstable`, not `blocked`. So no `PUT` to turn it off is needed.
- **Required checks:** all three are success on the head SHA.
- **Merge commit:** allowed, and it is the only allowed method. The staged gate needs it anyway (2 parents).

**A21: met. The PR is mergeable without an approval click**, so the D11 fallback does not apply. Evidence: the read-back above, `mergeable_state: "unstable"` with all required checks green, and the approval count of 0. The final proof is the merge itself; record it at B2.

## 3. What the merge triggers

- `deploy.yml` (`on: push` to `develop` and `main`; the file arrives on `main` with this merge) runs `check` (calls `ci.yml`) → `build` (`CLOUDFLARE_ENV=production react-router build`, artifact `build-production`) → `deploy-production` (`if: github.ref == 'refs/heads/main'`, `environment: production`). `deploy-staging` and `release-pr` are skipped. `ci.yml` has no push trigger, so there is no second run.
- **`production` environment gate:** its only protection rule is `branch_policy` (custom: `main` only). There are no reviewers or wait timer (the team plan refuses them, Y9), so **no approval click in Actions**. Its secrets are `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`, and its variable `RELEASE_MERGER` = `rafalwolak`.
- **The real gate is `staged-gate.mjs`**, run before any remote step. Checked against today's facts:
  - The merge commit has 2 parents; `HEAD^2` = `82da757`. Pass, if merged with B2.
  - `HEAD^2` is on `origin/develop`. Pass.
  - The tree equals `HEAD^2`. Pass: `main` `959860b` is an ancestor of `develop` (`git log develop..main` is empty), so the merge tree is the `develop` tree.
  - The newest `deploy.yml` push run on `develop` for `82da757` is `47422924945`: path `.github/workflows/deploy.yml`, `head_branch` develop, `event` push, success. Its `deploy-staging` job is success, with step `deployed` success. Pass.
  - `github.actor` and `github.triggering_actor` must both be `rafalwolak`. **The user must merge as `rafalwolak`**; a merge by anyone else fails the gate before anything remote runs.
- **Then `deploy-target` with `target: production`:** a stale-commit skip if `main` moved; an install with no token; a source config check; the artifact `place`; `identity`; `secret list` plus the required-secrets check; `deployments list` (records the previous version); `d1 migrations list` plus `migration-guard`; `d1 migrations apply`; `identity` again; `versions upload`; `versions deploy <id>@100%`; `smoke.mjs production`. The job summary prints the new and previous version ids.
- **`wrangler.jsonc` on the PR head:** `env.production` is present. `name: "cimelia-inventory"`. D1 `DB` → `cimelia-inventory` / `05c0a961-c0ff-4c19-a34d-f433ce7bee49`, `migrations_dir: migrations`. R2 `IMAGES` → `cimelia-inventory-images`. Routes `inventory.cimelia.pl` and `studio.cimelia.pl` (custom domains). `workers_dev: true`, `preview_urls: false`, `secrets.required: ["BETTER_AUTH_SECRET"]`. vars `APP_ENV: "production"`, `BETTER_AUTH_URL: "https://studio.cimelia.pl"`, `AUTH_EXTRA_ORIGINS: ""`, `REDIRECT_HOSTS: "inventory.cimelia.pl,cimelia-inventory.design4pro.workers.dev"`.
  - These equal the top level. Against the top level now live (Deploy B, `454b6fb`), the only new production key is `vars.APP_ENV = "production"`.
  - `compatibility_date` `2026-11-29` and flags `nodejs_compat` are unchanged.
- **Pending D1 migrations for production: none.** `migrations/` is identical on `main`, on `develop` and on the Deploy B commit `454b6fb`: `0000_init.sql`, `0001_talented_johnny_storm.sql`, `0002_loose_morph.sql`. `git diff --name-status` is empty, and `app/server/db/` has no change since `454b6fb`. The last remote list (release 1, 2026-12-03) said "No migrations to apply!" after `0002` was applied. The remote list was **not run** here (brief). The pipeline's own list and guard run it, and the summary should print "Pending migrations at start: none".

## 4. `develop` vs `main`, and what production actually receives

- `main..develop`: 5 commits. They are the merge `82da757` (PR #8) and `a7031e6` (APP_ENV, Access JWT check, staging badge, staging wrangler env), `521ad21` (staging dev harness, T6 probes, smoke docs), `f2965d0` (`secret-pipe.sh` plus its T10 test) and `8d0a6cd` (deploy and release CI). `develop..main` is empty.
- That diff is 69 files, +9887/−56:
  - CI: `.github/actions/deploy-target/action.yml`, `.github/scripts/*.mjs`, `.github/list-l.txt`, `workflows/ci.yml`, `workflows/deploy.yml`;
  - app: `workers/app.ts`, `app/server/app-env.ts`, `app/server/access-jwt.ts`, `app/components/staging-badge.tsx`, `app/lib/staging.ts`, `entry.client.tsx`, `entry.server.tsx`, `root.tsx`, locales en and pl;
  - config: `wrangler.jsonc`, `package.json`, `vitest.config.ts`;
  - tests, e2e and probes.
  - No migrations, no schema change.
- **Beyond the staging pipeline: yes.** Production runs version `b15d0558` (Deploy B, `main` `454b6fb`). Since then `main` gained the designer phase-3a work, which was **never deployed**: `b9ec0bf` (peyote and brick stitches, word chart), `831f54d` (merge of PR #6), `3b1418b` (word chart fixes) and `959860b` (merge of PR #7). That is 59 files, +6125/−328, with no migration. So this deploy ships phase 3a plus the staging pipeline (`454b6fb..82da757`). Staging (`a3df2ebf`) already runs exactly this tree.
- `workers/app.ts` changed (`454b6fb..82da757`, +33/−25), so the 411 checks of execute step 3 apply. `app/server/body-limit.ts` is unchanged.

## 5. After-deploy checks (run by the deployer after B2 unless marked user)

| Row | What | Owner | Recorded already? |
|---|---|---|---|
| Std smoke | `/` 302 to `/login`, `/login` renders; AS metadata `issuer` = `https://studio.cimelia.pl/api/auth`; POST `/mcp` without a token 401 with `WWW-Authenticate`; `inventory.cimelia.pl/x?a=1` 308 to the same path and query on studio; Worker logs 2 min via the Cloudflare MCP | deployer | no |
| E12 (411) | bodiless POST `/logout` and DELETE `/mcp` with `--http1.1`, `--http2`, and `--http3-only` via `/opt/homebrew/opt/curl/bin/curl` (present): none gives 411 | deployer | no |
| AD10 / A17 | the pipeline smoke passes with no `X-Robots-Tag`; the run deploys the user's merge commit; record `github.actor`, `github.triggering_actor` and the gate's `gate facts:` line | deployer | no |
| A31 / AD14 (prod) | the `deploy-production` log: the sparse list names no `.env*`, `wrangler.json`, `wrangler.toml`; both `identity` steps pass | deployer | no |
| AD14 (staging part) | the same, in the `deploy-staging` log of `47422924945` | deployer | **no**: the Y10 rows do not record it |
| AD11 | the existing Claude Code connector to `studio.cimelia.pl` still lists its tools | user | no |
| A15 / AD8 | production `/mcp` refuses a staging token with 401, or is skipped if the user declines | user | no |
| G19 | production: create a small peyote design, word chart, Copy, paste into a note in Safari (phase 3a ships in this release) | user | no (open in `docs/plans/beadbrush-parity-phase-3a.md:252`) |
| AD6 | `search_items` on staging returns `Sample` items only | deployer | **no**: Y11 marks it not run |
| AD1 | `/` and `/signup` without Access redirect to Access | deployer | partial: `/` only (Y10 rb (a), Y14 rb (d)); `/signup` not recorded |
| AD2 | bypass paths, `/.well-known/a/b`, `/mcp/x`, and the `--path-as-is` near misses | deployer | no |
| AD7 | `X-Robots-Tag` on `/.well-known`; the asset part is user | deployer and user | no |
| AD13 / A30 | all setup read-backs (both rulesets, environments, `RELEASE_MERGER`, secret names, Actions settings, domains) | deployer | partial: the `main` ruleset (Y10b rb (a)) and environments, secrets and variable (re-read in this preflight) match; the full A30 set is not recorded |

## 6. Rollback

- **Current production version: `b15d0558-1af3-42e0-bca7-6adf471f490a`** (deployment `ff01254b-f961-4afa-8fdf-e906197be21d`, 2026-12-04T08:26:09Z, Deploy B). The last live read-back of this was Y6 rb (c) at about 13:50Z; Y10 rb (b) at about 20:52Z saw production unchanged by curl only. It was not re-read live here (no wrangler or Cloudflare calls). The job summary's "Previous version" is the authoritative id, so check that it prints `b15d0558…` before using the command below.
- Command (runbook Y13, form "after Y12"), **only after the user's yes**:

  ```sh
  (cd studio && env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler rollback b15d0558-1af3-42e0-bca7-6adf471f490a --env production --message "<why>" --env-file /dev/null)
  ```

- **Caveat:** the local `studio/` checkout is on `feat/designer-peyote-brick-word-chart` at `3b1418b`. It is dirty (`README.md` modified, `e2e/staging/` untracked), and its `wrangler.jsonc` has **no `env.production`**, so `--env production` would fail there. Either run the command from a clean `main` checkout after Y12, or, from the current checkout, use the pre-Y12 form without `--env`. Both target `cimelia-inventory`:

  ```sh
  (cd studio && env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler rollback b15d0558-1af3-42e0-bca7-6adf471f490a --message "<why>" --env-file /dev/null)
  ```

  Rolling back takes production back to before phase 3a too. D1 is not rolled back; there are no migrations in this release, so the schema is the same.

## Blockers

None.

Conditions for the merge:
- the PR head is still `82da757`;
- the merge method is a merge commit;
- the merger is `rafalwolak`.

Preflight items the brief did not ask for and that were not run:
- local `typecheck`, `test` and `build`: the local checkout is not `develop`, and CI ran `check / check` and `build` on `82da757`;
- live Cloudflare reads (no wrangler or Cloudflare calls under this brief).

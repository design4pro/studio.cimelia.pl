# Studio staging: coverage table

Plan: `docs/plans/studio-staging.md` rev 7.1, §5 (acceptance criteria), §6 (tests T1 to T10, smoke rows). Worktree
`.worktrees/studio-staging`, branch `feat/studio-staging` (uncommitted, on `454b6fb`). Written by `tester`, step 5,
2026-12-04; refreshed 2026-12-04 for rev 7.1 (verifier findings). Status words: **passing**, **failing (reason)**,
**written** (exists, not run in this step), **deferred (reason)**, **not written (reason)**.

Files (all under `studio/`): **WC** `test/wrangler-config.test.ts`, **AE** `test/app-env.test.ts`, **EAE**
`test/entry-app-env.test.ts`, **AJ** `test/access-jwt.test.ts`, **ACF** `test/access-certs-fetch.test.ts` (new in
step 5), **DS** `test/domain-switch.test.ts`, **LOC** `test/locales.test.ts`, **RP** `test/route-prefixes.test.ts`,
**PS** `test/probes-staging.test.ts`, **DSC** `test/deploy-scripts.test.ts` (T7), **DW** `test/deploy-workflow.test.ts`
(T8), **SPT** `e2e/staging/setup/secret-pipe.test.sh` (T10), **SMK** `e2e/studio-staging.smoke.md`.

Run of step 5: typecheck exit 0; `vitest run` 50 files, 1804 passed, 3 failed (ACF, red on purpose), 1 skipped.
**Latest run (2026-12-04, after the env-alias and README tests):** typecheck exit 0; `vitest run`
**52 files, 2244 passed, 0 failed, 1 skipped** (2245); DSC 235 passed; DW 190 passed; SPT `T10: 552 passed, 0 failed`.

## Bug found in step 5

| Item | Status |
|---|---|
| `fetchAccessCerts` passes `redirect: "error"` (`app/server/access-jwt.ts:51`); workerd throws `TypeError: Invalid redirect value` before any I/O, so every staging request outside the bypass list is 403, valid token included | **fixed, passing**: `app/server/access-jwt.ts:54` now passes `redirect: "manual"`; ACF "uses fetch options workerd accepts…", "does not follow a redirect: a 302 … is refused, and no second request is made", "verifyAccessJwt with the default fetcher reaches the certs fetch" were red in step 5 and pass now; ACF "workerd itself refuses redirect: \"error\"" passes (the probe). Mutation check for the implementer: put `"error"` back, the 3 tests go red |

## §6.1 / §6.2 test ids

| Id | Case | Covered by | Status |
|---|---|---|---|
| T1 | `stagingProblems` / `productionEnvProblems` give `[]` on the shipped config; `deployBProblems` on top level and `env.production` | WC "env.staging breaks no §3.3 rule", "env.production breaks no §3.3 rule", "Deploy B rules pass on the top level and on env.production" | passing |
| T1 | staging mutations: route `studio.cimelia.pl`; extra route; `workers_dev` true / missing; `preview_urls` missing; production D1 id / bucket reused; `secrets` missing; `APP_ENV` "Staging"; binding renamed; `name` set; `ACCESS_TEAM_DOMAIN` missing / `127.0.0.1:8787` / `evil.example.com`; `ACCESS_AUD` empty | WC staging mutation table (earlier tester) | passing |
| T1 | production mutations: `env.production` missing; `name` missing; D1 id differs; route missing; `REDIRECT_HOSTS` differs; `APP_ENV` "staging"; `workers_dev` false; an `ACCESS_*` var | WC production mutation table; "the env.production name check survives deep-equal" | passing |
| T1 | shared: staging host in production `AUTH_EXTRA_ORIGINS` / `REDIRECT_HOSTS`; a third `env` key | WC shared mutations; near miss "a host that only contains the staging name is not flagged" | passing |
| T2 | `parseAppEnv` both kinds; rejects `undefined`, `""`, `"Staging"`, `" staging"`, `"prod"`; staging with no / malformed team domain; no AUD | AE "T2 parseAppEnv …" (8 values, team-domain table, AUD table) | passing |
| T2 | production: same object for 200, 308, streamed body; never calls `verify` | AE "T2 withAppEnv in production …" | passing |
| T2 | staging: header on each response; streamed body whole; 308 keeps `Location`; two `Set-Cookie`; GET and HEAD `/robots.txt` without `next()`; POST `/robots.txt` and `/robots.txt/x` go on | AE "T2 withAppEnv in staging: headers and bodies" | passing |
| T2 | JWT valid with `aud` string and array; each A23 failure → 403 with header and no `next()`; unknown kid refetches once | AE "T2 Access JWT on staging (A23)"; AJ "certs cache"; ACF (default fetcher) | passing (the default fetcher too, since the bug row fix) |
| T2 | bypass paths and subpaths pass with no header; `/mcpx`, `/.well-knownx`, `/robots.txtx` need it; `/mcp\..\signup`, `/.well-known/%2e%2e/signup` parse to `/signup` in workerd and need it (P32) | AE "T2 which paths need the JWT on staging" (3 tables + P32 near miss `/mcp%2f..%2flogin`) | passing |
| T3 | production entry: `/`, `/mcp`, `/.well-known/oauth-protected-resource/mcp`, `/robots.txt` carry no `X-Robots-Tag`, need no JWT | EAE "T3 production entry …" | passing |
| T3 (extra) | staging entry with the real handlers: expired JWT, other AUD → 403; bypass answers keep their headers; robots body | EAE "T3 staging entry …" | passing |
| T4 | POST `/logout` with `Origin: https://preview-studio.cimelia.pl` → 403 | DS "T4 (plan studio-staging §3.5, R3) …" | passing |
| T5 | key parity covers `staging.*` | LOC "T5 … the staging badge strings exist, non-empty, in en and pl" plus the existing parity test | passing |
| T6 P3 | vitest top-level pin with `CLOUDFLARE_ENV=staging` exported | PS "P3: …" (2 tests) + `e2e/staging/probes/p3-vitest-env.sh` | passing (script run by the earlier tester) |
| T6 P8 | `new Response(res.body, res)` keeps 308, `Location`, streamed body, two `Set-Cookie` | PS "P8: …" | passing |
| T6 P46 | `p46-headers.sh` | `e2e/staging/probes/p46-headers.sh` | **passing**, run in step 5 (worktree source, wrangler 4.170.0): same result as 0h; see SMK L10 |
| T6 P47 | `p47-place.sh` | `e2e/staging/probes/p47-place.sh` | **passing**, run in step 5: every case as 0h (A moved: 0 reads under A; `--env` mismatch exit 1; 3b "Found both…" exit 1) |
| T6 P1 / P43 | `p1-build.sh` (also records the key set) | `e2e/staging/probes/p1-build.sh`: staging, production and plain builds checked against the source `wrangler.jsonc`; key set vs `built-config-keys.json`; exact redirect; near miss `CLOUDFLARE_ENV=Staging` fails and leaves the old `build/` | **passing**, T6 run 2026-12-04 (worktree source, wrangler 4.170.0); same as 0b/0d; also covers A3 and A4 "plain `build` gives no target" (RESULTS-T6.md) |
| T6 P5, P5b | migrations and secrets read the source config plus `--env` | `e2e/staging/probes/p5-secrets-d1.sh`: `secret list/put`, `d1 migrations list --remote`, `d1 migrations apply/list --local`, each with no build, a staging build and a production build; `--env`, no `--env`, `CLOUDFLARE_ENV`; near misses `--env Staging` and swapped D1 names | **passing**, T6 run; same as 0b/0d (now with the real staging D1 id) |
| T6 P6, P20b, P20c | `p6-deploy.sh` with a 127.0.0.1 stub | `e2e/staging/probes/p6-deploy.sh`: 4 build states (staging, production, plain, none) × 5 flag forms (none, `--env staging`, `--env production`, `CLOUDFLARE_ENV=staging`, `CLOUDFLARE_ENV=production`) × `deploy`, `versions upload`, `versions deploy` (all `--dry-run`) | **passing**, T6 run; same as 0b/0d; new: a `CLOUDFLARE_ENV` mismatch is refused like `--env`; a plain build goes out as `cimelia-inventory` under every flag (RESULTS-T6.md) |
| T6 P12 | a token from one instance gets 401 on the other's `/mcp` | `e2e/staging/probes/p12-cross-token.sh`: two local dev instances; A→B and B→A 401 `invalid_token`; controls 200; near misses no token and an altered token 401; issuers differ | **passing**, T6 run; same as 0b. Live check stays AD8 |
| T6 P34 | `p34-install.sh` (canary lifecycle scripts and pnpmfile) | `e2e/staging/probes/p34-install.sh`: fresh-store install with canaries; `./node_modules/.bin` calls; `pnpm exec` with and without the pnpmfile; `--config.verify-deps-before-run=false`; `--ignore-pnpmfile exec` | **passing**, T6 run; same as 0d except `node_modules` was not removed after the pnpmfile mismatch (recorded, not asserted) |
| T6 P48 | `p48-secret-pipe.sh`, whole probe (gate for Y6, Y8b) | `e2e/staging/probes/p48-secret-pipe.sh`, cases A to I | **PASS, 25 of 25 checks, 0 FAIL, `VERDICT PASS`** (2026-12-04 13:18Z, wrangler 4.170.0, after the `classify` fix; first run 13:14Z FAIL 2/25, both G). RESULTS-T6.md "P48 secret pipe" |
| T6 P48 | … creates the stub Worker when missing without a stdin prompt | `e2e/staging/probes/p48-secret-pipe.sh` case A (10007 → script PUT multipart → secret PUT; non-interactive fallback "yes" logged) | **passing** (2026-12-04 13:18Z run, stub, wrangler 4.170.0) |
| T6 P48 | … stores exactly the piped bytes | case A (canary: length, sha prefix, no newline, once), C (Worker exists), D (real `openssl rand -base64 32 \| tr -d '\n'`: 44 base64 chars, no newline); near miss E (no `tr`: wrangler trims the newline, recorded) | **passing** |
| T6 P48 | … prints no part of them to stdout, stderr or any file under `WRANGLER_LOG_PATH` | case A leak scan (whole canary and every 12-char slice) over output, `WRANGLER_LOG_PATH` (control: 1 log file written), HOME, TMPDIR, the copy, the stub log; near miss F (`WRANGLER_LOG=debug`: 0 leaks, recorded) | **passing** |
| T6 P48 | … `CLOUDFLARE_API_TOKEN` in env is the bearer even when an OAuth login exists | case A (every request `auth=env-token`), control B (same fake OAuth login, no token: `auth=oauth-token`) | **passing** |
| T6 P48 | Y6 call `secret-pipe.sh auth-secret staging` end to end (gate for Y6) | cases G (Worker missing), G2 (Worker there, no secret), H (rerun → `fail pre-secret exists`), I (two accounts → stops before any put) | **passing** (2026-12-04 13:18Z, 25/25): G was failing (`fail pre-secret other` on a missing Worker, `classify` did not know the 4.170.0 text); fixed in `classify`, G now gives the six ok lines. Regression in T10 (row below) |
| T10: `classify` reads wrangler 4.170.0's missing-Worker text as not-found | SPT "auth-secret staging, Worker not created yet" (stub prints `Worker "cimelia-inventory-staging" (env: staging) not found.`), "…, Worker missing, not-found text without (env: ...)", "…, Worker missing, older [code: 10007] form"; near misses "auth-secret, near miss: secret list fails with 'route' / 'found' / 'nodot' text" (`Route not found.`, `Worker "x" found.`, no closing dot → `fail pre-secret other`, no put) | **red shown** (535 passed, 17 failed, all `fail pre-secret other`), then fixed in `classify`: 552 passed, 0 failed; mutants `/not found/` and `/Worker ".*"/` each killed by the near misses (6 failures) |
| T7 | JSONC reader on the real `wrangler.jsonc` | DSC "parseJsonc" (real file; strings; unterminated comment or string) | passing |
| T7 | `--env` per target; `resolve` pass and fail per (target, ref) | DSC "sourceProblems (A1.2 step 5 …)" (real file both targets + mutation table); "resolveTarget (A9 …)" (pass pairs, wrong-ref table, unknown targets incl. `__proto__`) | passing |
| T7 | `identityProblems` pass per target, pass with foreign absolute `configPath`/`userConfigPath`, each A11 and A18 failure (parent `.wrangler/deploy/` included) | DSC "identityProblems": "passes a %s build…", "…another machine's absolute paths (ignored, P47)", "fails a production build checked as staging, and the reverse (A18)", failure table (A11 and A18 rows), "fails an absolute main…" | passing |
| T7 | `identityProblems` fails closed when called without `workdir` (verifier finding, rev 7.1) | DSC "identityProblems › fails closed when called without the workdir argument" | **red shown** (2026-12-04: `expected [] to include 'working directory entries missing'`, the old default `{entries: [], trackedPaths: []}` passed), then the implementer removed the default in `wrangler-config-check.mjs:347`: passing |
| T7 | `place` with each A26 failure; staging `_headers` written, production none | DSC "place": "places a %s artifact, writes the redirect, removes what was there", refusal table, "refuses an artifact without server/wrangler.json…", "placeProblems refuses parent and empty path segments", "refuses an unknown target…" | passing |
| T7 | `stagedGateProblems`: one case per A10 failure (lists out of order) plus the pass case | DSC "stagedGateProblems": pass, "older failed then newer successful, either order", failure table (non-merge, octopus, second parent, tree, no run, other path / near miss `deploy.yaml`, branch, event, head_sha, in progress, job failed / skipped, older success then newer failure, jobs of the older run, stale-commit skip, no `deployed` step, near miss `deployedx`, no / two / `deploy-staging-x` jobs, actor, triggering actor, `RELEASE_MERGER` unset / near miss with a space), "checks the actor also on a non-merge commit", "newestRun sorts…" | passing |
| T7 | `releasePrBody`: list-L paths first, "none" when empty, glob near misses | DSC "releasePrBody": "reads the real list-l.txt…", "matches list-L paths with their near misses", "puts the list-L section first…", 'says "none"…', "keeps a backtick…" | passing |
| T7 | B1 rows (`workdirProblems`, parent config, list L) | see "Security review B1" below | passing |
| T8 | App. A2 rules 1 to 13 on the real files | DW "App. A2 on the real files" (3 tests) | passing |
| T8 | one mutation fixture per rule that must fail (each value in the plan's list) | DW "App. A2 rules fire on mutation fixtures": rule 1 (second `environment: production` job, `${{ 'production' }}`), 2 (`workflow_dispatch`, `pull_request_target`), 3 (`contents: write` on release-pr, `permissions` missing, `checks`/`statuses`/`id-token: write`, near miss `checks: read`), 4 (a step between identity and upload), 5 (`CLOUDFLARE_ENV` on a deploy step, `--ignore-scripts` missing, a cache), 6 (tag-pinned, also nested in `action.yml`; `docker://`), 7 (an `.mjs` importing a package), 8 (`--name` on a wrangler line), 9 (`pnpm exec wrangler`, `pnpm run x`, no `env -u CLOUDFLARE_ENV`), 10 (build-dir secrets-file check missing or after the upload), 11 (literal `design4pro/…`), 12, 13 (rows below); "every rule 1 to 13 has a mutation fixture"; pass list | passing |
| T9 | `ACCESS_BYPASS_PATHS` equals §3.7 | RP "T9 ACCESS_BYPASS_PATHS equals the plan §3.7 table" (order, frozen) | passing |
| T9 | no route / `public/` file on a bypass prefix; near misses `mcp-tools`, `public/robots.txt`; `public/_headers` and `_redirects` absent with the reason | RP "T9 no route or static file on a bypass prefix" (fixture tree, near misses, `_redirects` reason) | passing |
| T10 | B1: every wrangler argv holds exactly one `--env-file /dev/null`, last; near misses refused | SPT "every wrangler call (wr and token_deployments) passes exactly one --env-file /dev/null (B1)" in each case; argv self-test (see "Security review B1" below) | passing (552/552, 2026-12-04) |
| T10 | A29: noisy stubs; every output line in the App. A8 vocabulary, no canary; canary reaches the sink once; refusals (`bash -x`, `WRANGLER_LOG=debug`, `WRANGLER_LOG_SANITIZE=false`, failed source check, wrong clipboard shape, existing `BETTER_AUTH_SECRET`); `WRANGLER_LOG_PATH` removed; script-text lint | SPT per-subcommand cases (`auth-secret`, `cf-token`, readback, refusal and lint cases) | passing (552/552, 2026-12-04). Value-by-value names not re-mapped in this refresh: see the SPT output |

## Security review B1 and permissions (step 10 regression tests, 2026-12-04)

Files: **DW** `test/deploy-workflow.test.ts`, **DSC** `test/deploy-scripts.test.ts`, **SPT**
`e2e/staging/setup/secret-pipe.test.sh`, **P48E** `e2e/staging/probes/p48-envfile.sh`. "Red not shown: code landed
first" means the deployer's fix was in the worktree before the test was written. Mutation check for the implementer:
each row's named mutation fixture reproduces the pre-fix line, and the rule fires on it.

| Case | Covered by | Status |
|---|---|---|
| T8: every wrangler line in workflows and the action carries exactly one `--env-file`, value `/dev/null` | DW rule 12 in `lintProblems`; mutations "--env-file dropped from versions upload", "…from secret list", "--env-file naming the staging dotenv file", near misses `/dev/nullx`, `--env-files`, a second `--env-file`, a second file through `--envFile`, "a new wrangler step in deploy.yml without --env-file"; passes `--env-file=/dev/null` and quoted | passing; red not shown: code landed first (the two "dropped" mutations are the pre-fix lines) |
| T8: deploy jobs use a sparse checkout limited to list L | DW rule 13: one `actions/checkout`, `sparse-checkout-cone-mode: false`, each pattern a literal anchored path covered by list L, none a dotenv file, `wrangler.json` or `wrangler.toml`, no wildcard, `/.github/`, `/wrangler.jsonc`, `/package.json`, `/pnpm-lock.yaml`, `/migrations/` present; no `git sparse-checkout/checkout/switch/restore/reset/read-tree/worktree` in a deploy job or the action. Mutations: no sparse list, cone default, cone true, `/.env.production`, `/wrangler.toml`, near miss `/wrangler.json`, `/*`, near miss `/wrangler.json*`, `/app/`, near miss `/`, `/.github/` missing, `git sparse-checkout disable` | passing; red not shown: code landed first |
| T8: `writes()` forbids `checks: write`, `statuses: write`, `id-token: write` in any job | DW rule 3; mutations "checks: write at the top of ci.yml", "statuses: write on a job of a new workflow", "id-token: write on the ci.yml check job"; near miss "checks: read" passes | passing; red not shown on the tree (test-only change; each mutation fires only with the new keys) |
| T8: old pins updated to the new text | DW "the parsed files hold what the rules assume" (upload line now has `--env-file /dev/null`); rule-8 "--config on a wrangler line" anchor | passing |
| T7: `identityProblems` refuses `.env`, `.env.staging`, `.env.production.local`, `wrangler.json`, `wrangler.toml`, tracked `node_modules/x` | DSC identity failure table (those six plus `node_modules/.bin/wrangler`, nested `app/node_modules/y`, missing entries, missing trackedPaths); "refuses each refused entry once" | passing; red not shown: code landed first |
| T7: accepts a clean tree | DSC "passes a %s build…" (now with a clean workdir), "passes a clean sparse checkout; near misses environment.md, dotenv.txt, my.env, wrangler.jsonc.bak, tracked node_modules_notes.md and node_modulesx/"; `workdirProblems` "accepts a clean tree" and 5 near-miss entries | passing |
| T7: a wrangler config in a parent directory (`hasWranglerConfig`) | DSC "a wrangler config in a parent directory" | passing; red not shown: code landed first |
| T7: `workdirProblems` fails closed when a field is missing | DSC "fails closed on a missing or non-array field" | passing |
| T7: list L holds `.env*`, `**/.env*`, `wrangler.json`, `wrangler.toml` | DSC "list L holds the B1 patterns…", "matches dotenv files and the other wrangler configs, with near misses" (`my.env`, `envs/x`, `wrangler.json.md`, `docs/wrangler.tomlx`) | passing; red not shown: code landed first |
| T7: `release-pr-body.mjs` flags a `.env.staging` change | DSC "releasePrBody flags a .env.staging change in the list-L section" | passing |
| T10: `wr()` and `token_deployments` pass `--env-file /dev/null` | SPT "every wrangler call (wr and token_deployments) passes exactly one --env-file /dev/null (B1)" in every case with a wrangler call; the `secret put` argv pin; argv self-test with near misses (`/dev/nullx`, `--env-files`, a second `--env-file`, `--envFile`, `--env-file=other`, bare flag) | **red shown** (413 passed, 17 failed, all B1), then the tester applied the fix to `secret-pipe.sh`: 430 passed, 0 failed |
| T6: B1 probe | P48E: control without `--env-file` (attack path) for `.env.staging`, `.env`, `.env.production.local`; fixed form; sanity rows | PASS (15 checks); control: stub B got 5 requests in each case (RESULTS-T6.md) |
| `package.json` scripts that run remote wrangler (`db:migrate:remote`, `db:migrate:staging`) carry `--env-file` | superseded by the N1 rows below | covered (security re-check N1) |

### Security re-check low findings N1 to N3 (2026-12-04)

| Case | Covered by | Status |
|---|---|---|
| N1: every `package.json` script part with `--remote` has exactly one `--env-file` | DW rule 12 (package.json loop); mutations "N1: package.json db:migrate:staging without --env-file", "N1: … db:migrate:remote with --env-file twice", "N1: a new remote package.json script with neither flag" | passing; red not shown: code landed first (the "without --env-file" mutation is the pre-fix script) |
| N1: … whose value is `/dev/null` | DW mutation "N1: package.json --env-file naming a dotenv file" | passing; red not shown: code landed first |
| N1: … followed immediately by a flag | DW mutation "N1 near miss: package.json --env-file /dev/null followed by the positional database name"; passes "12: --env-file /dev/null last in a package.json script" | passing; red not shown: code landed first |
| N1: … and exactly one `--config wrangler.jsonc` | DW mutations "N1: … db:migrate:remote without --config wrangler.jsonc", "N1 near miss: package.json --config wrangler.json (one letter short)", "N1: package.json --config wrangler.jsonc twice" | passing; red not shown: code landed first |
| N1: scripts without `--remote` need neither flag | DW pass "N1: a local package.json script needs neither flag (db:migrate:local)" | passing |
| N1 side effect: rule 8 now allows `--config` in package.json only as `wrangler.jsonc` (it refused any `--config`, so the landed package.json failed 10 DW tests) | DW mutations "near miss: package.json --config naming another file", "package.json -c wrangler.jsonc (the short alias)"; workflow lines keep "--config on a wrangler line" | passing |
| N2: `wrangler.json` in the studio root stops `secret-pipe.sh` with `fail start other` before any wrangler call | SPT "auth-secret staging / cf-token staging with a wrangler.json in the root": non-zero exit, "prints exactly 'fail start other'", "no tool ran (not even the source check)", "zero wrangler calls" | **red shown** (482 passed, 20 failed, all N2), then fixed in `secret-pipe.sh` (no `--config`): 498 passed, 0 failed |
| N2: … `wrangler.toml` | SPT same four checks with a wrangler.toml, both modes | **red shown** (in the 20 above); passing |
| N2 near miss: `wrangler.json.bak`, `wrangler.tomlx` do not stop it | SPT "auth-secret staging, near miss: a wrangler.json.bak / wrangler.tomlx in the root" (full happy path) | passing |
| N3: `ci.yml` permissions are allow-only, every value `read` or `none` (top level and each job) | DW rule 3 (`allowOnly` on ci.yml); mutations "N3: issues: write at the top of ci.yml", "N3 near miss: pull-requests: write on the ci.yml check job", "N3 near miss: packages: writex"; pass "N3: contents: none and issues: read" | **red shown** (3 mutations failed before the rule), passing |
| Rule 12 tightening: after `--env-file /dev/null` the next token is a flag or the end of the command (a shell redirect, pipe or `;` counts as the end) | DW mutations "a positional after --env-file /dev/null (yargs reads it as a second env file)", "near miss: a positional after --env-file=/dev/null (the = form)"; pass "12: --env-file /dev/null at the end of a wrangler line, then a redirect"; the real action line `d1 migrations list … --env-file /dev/null > …` | **red shown** (both mutations failed before the rule), passing |
| Env alias (2026-12-04): wrangler 4.170.0 declares `env: { alias: "e" }` (`wrangler-dist/cli.js` :215115) and its yargs-parser takes `-e x`, `-e=x`, `--env=x` and short groups (`-ye x`, cli.js :22664-22704); every form counts toward "exactly one env flag" on each workflow/action wrangler line and each remote package.json part (rule 8) | DW `envFlags` reader table (11 cases: `--env`, `--env=`, `-e`, `-e=`, `--e`, `-ye`, two flags; near misses `--env-file /dev/null`, `--environment`, `grep -e` after a pipe, `env -e` before wrangler give `[]`); mutations "env alias: --env "$TARGET" -e production on versions upload", "env alias: -e=production after --env on versions deploy", "env alias: --env=production after --env on secret list", "env alias near miss: a short group -ye production", "env alias: a new deploy.yml wrangler line with --env staging -e production", "env alias: a remote package.json script with -e twice"; passes "8: -e "$TARGET" as the only env flag", "8: --env="$TARGET" (the = form)", "8: --env-file /dev/null moved before --env (--env-file is not an env flag)", "8: a -e after a pipe belongs to grep, not wrangler" | **red shown** (5 of the 6 mutations and the `-e "$TARGET"` pass were red before `envFlags`); "-e twice" already fired on the old no-`--env` check: red not shown for that form. Passing |
| README (2026-12-04): every `--remote` wrangler line inside a ``` fence carries exactly one `--env-file /dev/null`, exactly one `--config wrangler.jsonc` and exactly one env flag (any form) | DW "README: every --remote wrangler line …" (`readmeProblems`): real README passes and holds a `--remote` line; fails on `--env-file` dropped, `--env-file .env.production`, `--config` dropped, near misses `--config wrangler.json`, `-c wrangler.jsonc`, `--config` twice, `-e staging` or `--env=staging` added, no env flag, a new `--remote` line with neither flag; passes a non-remote `d1 create` line, a `#` comment naming `--remote`, prose outside the fence, `-e production` alone, `--env-file /dev/null` last | **red shown** (10 fails red with a stub checker), passing on the README as of the final run. Lines without `--remote` (`d1 create`, `r2 bucket create`, `secret put`) are not checked for `--config`: not written, the brief scopes the check to `--remote` |
| Sparse checkout leaves the dotenv files and `wrangler.json`/`.toml` out of the tree on a real runner | P48E covers wrangler only; the checkout itself | not written: needs an after-deploy check (inspect the deploy job tree once) |

## Acceptance criteria, clause by clause

| AC | Clause | Covered by | Status |
|---|---|---|---|
| A1 | only `preview-studio.cimelia.pl` as custom domain; `workers_dev`, `preview_urls` false; vars parse with `parseHostConfig` and `parseAppEnv` (staging, cloudflareaccess.com); D1 id and bucket differ; `BETTER_AUTH_SECRET` required; binding names equal; no `name` | T1 (WC) | passing |
| A2 | top level unchanged except `APP_ENV`; Deploy B tests pass; `env.production` deep-equals; `name` `cimelia-inventory`; no `ACCESS_*` | T1 (WC) | passing |
| A22 | no `deploy` script | DW rule 8 on the real `package.json`; mutation "a deploy script in package.json" | passing |
| A22 | `db:migrate:remote` applies `cimelia-inventory` with exactly one `--env production` | DW rule 8 A22 check (`MIGRATE_SCRIPTS`); mutations "A22: … --env values swapped", "A22: … database names swapped", near miss "A22 near miss: db:migrate:remote --env productionx"; "near miss: a remote package.json migration without --env" | **red shown** (2026-12-04, before the A22 check: 5 fixtures red), passing |
| A22 | `db:migrate:staging` applies `cimelia-studio-staging` with exactly one `--env staging` | same; near misses "… a second --env production after --env staging", "… applying cimelia-studio-stagingx" | **red shown** (in the 5 above), passing |
| A22 | exactly one env flag counts every form (`--env`, `--env=`, `-e`, `-e=`) | DW A22 check now reads `envFlags`; mutations "A22 env alias: db:migrate:staging --env staging -e production", "… --env staging -e=production", "A22 env alias: db:migrate:remote --env production --env=staging", "… -e staging (one flag, wrong value)", near miss "… --env=productionx"; passes "A22: db:migrate:staging -e staging", "A22: db:migrate:remote --env=production" | **red shown** for the two `-e` mutations and the `-e staging` pass (2026-12-04); `--env=staging`, `-e staging` wrong value and `--env=productionx` already fired on the old check: red not shown. Passing |
| A22 | no script carries `--name` | DW rule 8 (`package.json … --name or -c`); mutation "--name in a package.json script (db:migrate:staging)" | **red shown** against a mutated copy of the rule (`--name` → `--nameMUTANT`: 1 failed), rule restored: passing |
| A3 | `build:staging` gives name, `targetEnvironment`, staging host, D1, bucket | `e2e/staging/probes/p1-build.sh` (staging build checked against the source `env.staging`: name, target, vars, D1, bucket, exact routes; near miss: no `studio.cimelia.pl` route); also the P47 run | **passing**, T6 run 2026-12-04 (RESULTS-T6.md) |
| A4 | `build:production` gives name, target, hosts, D1, bucket; plain `build` no target | `e2e/staging/probes/p1-build.sh` (production build checked against the source `env.production`; plain build with `CLOUDFLARE_ENV` unset has no `targetEnvironment`); also the P47 run | **passing**, both clauses, T6 run 2026-12-04 (RESULTS-T6.md) |
| A5 | production: same object, no header, no JWT check, `/robots.txt` to the router | T2 (AE), T3 (EAE) | passing |
| A5 | staging: header on every Worker response, 308, 401, 403, CORS and `/.well-known` included | T2 (AE), T3 (EAE); SMK L1c | passing (unit); L1c deferred: step 9 |
| A5 | `/robots.txt` disallow-all | T2, T3; SMK L2 | passing (unit); L2 deferred: step 9 |
| A5 | placed staging artifact has `_headers` = D18 literal; production none | DSC "place › places a %s artifact, writes the redirect, removes what was there" (both targets); "the D18 _headers literal is exactly the plan's two lines" | passing |
| A5 | static assets on staging carry the header | P46, SMK L10 (local); AD7 (edge) | passing (local); AD7 deferred: after deploy |
| A6 | missing `APP_ENV`, another value, staging without `ACCESS_TEAM_DOMAIN` or `ACCESS_AUD` → every request fails | T2 (AE `parseAppEnv` tables); `getAppEnv` caches the throw per request | passing |
| A23 | 403 for: missing header, bad signature, unknown kid after one refetch, wrong `aud` (string and array), wrong `iss` (incl. no `https://`), expired, `alg` not RS256 (`none`, HS256), key only in `public_cert`, certs fetch failure | T2 (AE) with injected certs; SMK L9a, L9e (stub, end to end) | passing (unit); L9 deferred: step 9 after the bug fix |
| A23 | valid token passes, `aud` string and array | T2 (AE) injected; ACF (default fetcher); SMK L1a, L9e `audString=1` | unit passing, injected and default fetcher (bug row fixed); smoke: see SMK |
| A23 | `/mcpx`, `/.well-knownx`, `/robots.txtx`, `/mcp\..\signup`, `/.well-known/%2e%2e/signup` need the JWT | T2 (AE); SMK L9a, L9c, L9d (`.data` URLs) | passing (unit); harness check 403 on `/mcpx`, both raw URLs and three `.data` URLs; rows deferred: step 9 |
| A23 | bypass paths and subpaths need none | T2 (AE); SMK L9b | passing (unit); harness check 200/401 on four of them; L9b deferred |
| A24 | `ACCESS_BYPASS_PATHS` equals §3.7 | T9 (RP) | passing |
| A24 | no route first segment on `mcp`, `.well-known`, `robots.txt` | T9 (RP) | passing |
| A24 | `public/` holds no `_headers` or `_redirects` | T9 (RP) | passing |
| A7 | badge on every page, login and sign-up included | SMK L3a, L3b, L3f, L4a, L4b | deferred: step 9 |
| A7 | `noindex` robots meta on every page on staging | SMK L1a, L1b | deferred: step 9 |
| A7 | in production neither | SMK L5 | deferred: step 9 |
| A7 | badge strings in en and pl | T5 (LOC) | passing |
| A8 | typecheck and the full suite pass | rev 7.1 refresh run (header) | passing: typecheck exit 0; 52 files, 2200 passed, 0 failed, 1 skipped (step 5 had the 3 red ACF tests, now fixed) |
| A8 | vitest uses the top level also with `CLOUDFLARE_ENV=staging` exported | T6 P3 (PS + p3 script) | passing |
| A9 | both deploy jobs migrate before upload | DW rule 4, mutation "no migrations apply before the upload" | passing |
| A9 | credentials only on wrangler steps | DW rule 5, mutations "the token on a step that runs no wrangler (identity check)", "a secret in the build job" | passing |
| A9 | unknown target, or a target on the wrong ref, fails at `resolve` | DSC "resolveTarget (A9 …)" | passing |
| A10 | each staged-gate failure | DSC "stagedGateProblems" (T7 row above) | passing |
| A10 | deployment records are not read | DW "A10: staged-gate.mjs reads Actions runs and jobs only, never deployment records" (`gateReadProblems`, static read of the script): real file passes; fails on an api call to `deployments`, to `statuses`, to the combined `status`, a computed api path, a second `fetch(`, `gh` through `execFileSync`, near miss `actions/runs/…/pending_deployments`; passes near misses a comment naming deployments, a local `deploymentsChecked` | **red shown** (7 fails red with a stub checker), passing. Static only: the runtime reads are not traced |
| A11 | staging build naming `studio.cimelia.pl`; production build naming `preview-studio.cimelia.pl` | DSC identity failure table, first two rows | passing |
| A18 | step before `versions upload` is the identity check | DW rule 4, mutation "a step between the identity check and the upload" | passing |
| A18 | each listed identity failure, B1 workdir rows, `_headers` rows; foreign `configPath`/`userConfigPath` pass | DSC "identityProblems" (T7 rows above); missing `workdir` fails closed (new) | passing |
| A19 | `CLOUDFLARE_ENV` only on the two build steps; `env -u CLOUDFLARE_ENV` prefix; one `--env-file /dev/null` | DW rules 5, 9, 12 and their mutations | passing |
| A19 | non-cone sparse checkout of list-L paths | DW rule 13 (B1 section) | passing |
| A19 | no `pnpm exec/run/dlx`, `npx`; only pnpm command is the install | DW rule 9 mutations "pnpm exec wrangler…", "pnpm run x…", "npx…" | passing |
| A19 | `build/` and `.wrangler/deploy/` removed before build and place | DW rule 10 A19 check (a `rm -rf build .wrangler/deploy` step before both build steps); mutations "A19: the clean step removed from the build job", "A19: the clean step moved after the build steps", near misses "… removes build/ only", "… removes buildx and .wrangler/deploy". Before placing: DSC "place › places a %s artifact, writes the redirect, removes what was there" | **red shown** (4 fixtures red before the check), passing |
| A19 | `build` job fails before upload on a secrets-pattern file under `build/` | DW rule 10 mutations (check missing, after the uploads, before the build steps, near misses `dist/`, no `exit 1`) | passing |
| A19 | upload/deploy lines carry `--env`, no `--name` or `--config` | DW rule 8 mutations; exactly one env flag in any form (`--env`, `--env=`, `-e`, `-e=`): "env alias" mutations | passing |
| A20 | every wrangler secret/migration/upload/deploy/rollback command names `--env`, never `--name` (package.json, workflow, action) | DW rule 8 (workflow lines and package.json scripts) | passing; the runbook part is the deployer's preflight read, not a test |
| A25 | workflow files pass every App. A2 rule, each with a failing mutation | DW "App. A2 on the real files", "every rule 1 to 13 has a mutation fixture" | passing |
| A26 | `build` job no `environment`, no secret | DW rule 5 mutations "an environment on the build job", "a secret in the build job" | passing |
| A26 | deploy install `--frozen-lockfile --ignore-scripts --ignore-pnpmfile`, no cache | DW rule 5 mutations (`--ignore-scripts`, near miss `--ignore-pnpmfile`, cache, `package-manager-cache` default) | passing |
| A26 | `place` refuses a symlink, a path outside `server/`/`client/`, a dotfile other than `.assetsignore`, `client/_headers` or `_redirects` | DSC "place › refuses %s and places nothing" | passing |
| A27 | `releasePrBody` list-L paths first, or "none" | DSC "releasePrBody" | passing |
| A12 | seed refuses every host but localhost, 127.0.0.1, `preview-studio.cimelia.pl` with the marker | SMK L8a (no marker), L8b (spoofed `studio`, `inventory`, `*.workers.dev`, near miss `preview-studio.cimelia.pl.evil.test`) | written; deferred: step 9 (smoke run; the JWT bug that blocked it is fixed) |
| A12 | two runs create no duplicates | SMK L6, L7 | written; deferred: step 9 |
| A29 | fixed vocabulary; canary in no output line and no file left behind | SPT vocabulary checks, "canary in stdout", "canary in any file left in the root", "canary left in a file" | passing (552/552) |
| A29 | refuses under `set -x`, `WRANGLER_LOG`, `WRANGLER_LOG_SANITIZE`, or a failed source check | SPT `bash -x`, `WRANGLER_LOG=debug`, `WRANGLER_LOG_SANITIZE` cases; "no tool ran (not even the source check)" (N2) | passing |
| A29 | value reaches the sink only on stdin or the env of one wrangler call | SPT "canary reaches the sink only on the stdin of …" | passing |
| A29 | every wrangler call ends with exactly one `--env-file /dev/null` | SPT B1 checks (T10 row) | passing |
| A30 | read-backs equal committed bodies | SMK AD13 | deferred: after deploy (deployer) |
| A13 | unauthenticated `/` and `/signup` redirect to Access | SMK AD1 | deferred: after deploy |
| A13 | bypass paths, `/.well-known/a/b`, `/mcp/x` from the Worker without Access | SMK AD2 | deferred: after deploy |
| A13 | raw tricky URLs and `/mcpx`, `/.well-knownx`: Access login, 403 or 404, never a login page | SMK AD2 | deferred: after deploy |
| A14 | Claude Code connects; browser leg passes Access, login, consent, localhost callback | SMK AD4 | deferred: after deploy (user) |
| A14 | `search_items` returns staging seed data only | SMK AD6 | deferred: after deploy |
| A15 | production `/mcp` refuses a staging token, 401 | SMK AD8 | deferred: after deploy (user) |
| A16 | exactly one release PR, body starting with list L | SMK AD9 | deferred: after deploy |
| A17 | first production run deploys the merge commit; smoke passes with no `X-Robots-Tag` | SMK AD10 | deferred: after deploy (deployer) |
| A21 | ruleset check names, Actions-app source, up-to-date off; mergeable or the D11 fallback recorded | SMK AD9, Y10b | deferred: after deploy (deployer) |
| A28 | each token refused on the other Worker; Y10 deployed with no zone permission | SMK AD12 | deferred: after deploy (deployer) |

## Smoke rows (`e2e/studio-staging.smoke.md`)

| Row | Status |
|---|---|
| L1a, L1b, L1c | written; deferred: step 9, after the bug fix (every page is 403 until then) |
| L2 | written; deferred: step 9 (harness check: `/robots.txt` 200 with the header) |
| L3a to L3f | written; deferred: step 9 |
| L4a, L4b (remount rows) | written; deferred: step 9 |
| L5 | written; deferred: step 9 (runs on `e2e/domain-switch/dev.sh`, which now sets `APP_ENV` production). Signed in: **passing**, smoke run 2026-12-04 "Repeat run", row L5-signed-in (after `dev.sh` applies migrations) |
| N1 (production, signed in) | **passing**, smoke run 2026-12-04 "Repeat run", row N1-prod-signed-in (`/`, `/login`, `/no-such-page` at 375 and 1280) |
| L6, L7, L8a, L8b | written (`e2e/staging-seed.js`, syntax-checked only); deferred: step 9, after the bug fix |
| L9a to L9f | written; deferred: step 9 after the fix (harness check recorded for part of L9a to L9d) |
| L10 | **passing** (P46 run, step 5) |
| AD1 to AD9, AD12, AD13 | written; deferred: after deploy (step 14) |
| AD10, AD11 | written; deferred: after deploy (step 15) |

### Security re-check of `secret-pipe.sh`, fixes 1 to 4 (2026-12-04, for Y8, Y8b)

Red: 803 passed, 95 failed (pristine script, every failure on a new check). Green: **T10 880 passed, 0 failed**. Mutants of the fixed script, each caught: `token_deployments` without `--config` (20 fail), the old any-name not-found regex (12), no `CLOUDFLARE_API_BASE_URL` guard (8), no `WRANGLER_CACHE_DIR` guard (8), cross classified with the own env's name (1), `chmod -x` (1).

| Case | Covered by | Status |
|---|---|---|
| Fix 1: every wrangler call (`wr` and `token_deployments`) passes exactly one `--config wrangler.jsonc`, before `--env-file` | SPT "every wrangler call passes exactly one --config wrangler.jsonc, before --env-file (re-check fix 1)" in every case with a wrangler call; `secret put` argv pin now `… --env staging --config wrangler.jsonc --env-file /dev/null`; self-test near misses (no `--config`, `wrangler.json`, `../wrangler.jsonc`, `wrangler.jsoncx`, `--config=wrangler.toml`, twice, after `--env-file`, `--configs`, bare flag) | **red shown**; passing |
| Fix 1: a `wrangler.json` in a parent folder does not change the target (both modes) | SPT "auth-secret staging / cf-token staging / cf-token production, a wrangler.json in the parent folder" (full happy path) plus "every wrangler call reads the root's wrangler.jsonc" (the stub models wrangler's lookup from the cli.js source read) | **red shown** (3 cases resolved to the parent file); passing |
| Fix 1: … a parent `wrangler.toml` | SPT "…, a wrangler.toml in the parent folder" (both modes) | passing (control: wrangler.jsonc in the cwd wins over a parent .toml with or without `--config`) |
| Fix 1: `--config` makes wrangler skip the parent search (P48c a) | `p48c-config.sh` calls 1 to 8: controls without `--config` name `p48c-parent-staging` (secret list, deployments list); with `--config`, secret list/put and deployments list name only `cimelia-inventory-staging` / `cimelia-inventory`, whoami touches no Worker; near miss: parent `wrangler.toml` loses even without `--config` | **passing** with real wrangler 4.170.0 (2026-12-04 13:53Z, 19/19, RESULTS-T6.md "P48c"); red shown by the controls (the no-`--config` form reads the parent file) |
| Fix 1: `--config` bypasses the `.wrangler/deploy` redirect (P48c b) | `p48c-config.sh` calls 9 to 17: control `deploy --dry-run` without `--config` follows an app redirect (`p48c-redirect`) and fails closed on a parent redirect; with `--config`, deploy and versions upload name `cimelia-inventory-staging`, no redirect notice; the script's own commands never read the redirect, with or without `--config` | **passing** (same run); red shown by the controls |
| Fix 1 end to end: `secret-pipe.sh auth-secret staging` with a parent `wrangler.json` against real wrangler | P48 case J (six ok lines, every Worker request names `cimelia-inventory-staging`) | **passing** (P48 re-run 2026-12-04 13:53Z, 29/29); cf-token mode end to end with a parent file: T10 only (P48 models no GitHub), P48c calls 6, 7 cover its wrangler form |
| Fix 3 against real wrangler: the script refuses `CLOUDFLARE_API_BASE_URL` from outside; P48 G, G2, H, I reach the stub through the wrapper instead | P48 case K (`fail start other`, exit 1, stub got no request); G, G2, H, I unchanged in outcome | **passing**; red not shown in the probe (T10's no-guard mutant, 8 fails, covers it) |
| Fix 2: auth-secret not-found needs `Worker "cimelia-inventory-staging" (env: staging) not found.` (old `[code: 10007]` still accepted) | SPT happy cases "Worker not created yet", "older [code: 10007] form" | passing |
| Fix 2 near misses: `Worker "x" not found.`, `Worker "cimelia-inventory" (env: staging) not found.`, staging name with `(env: production)` | SPT "auth-secret, near miss: secret list says a Worker 'x' / 'prodname' / 'otherenv' is not found" → `fail pre-secret other`, no openssl, no put | **red shown**; passing |
| Fix 2: cf-token uses the name of the env the call targets | SPT "cf-token staging, cross says production's own Worker is not found" → `fail cross-production not-found`; "own says the staging Worker is not found" → `fail own-staging not-found`; near misses "cross says Worker \"x\" not found", "cross names the staging Worker under env production", "cf-token production, … own names the staging Worker under env production" → `other` | **red shown** (near misses); passing |
| Fix 2 deviation: the same text **without** `(env: staging)` still counts as not-found | SPT "auth-secret staging, Worker missing, not-found text without (env: ...)" (existing case kept green, as the brief asks) | passing; brief said "exactly" the env form, see return note |
| Fix 3: `CLOUDFLARE_API_BASE_URL`, `CLOUDFLARE_ACCOUNT_ID`, `WRANGLER_CACHE_DIR` set and non-empty → `fail start other`, no tool runs | SPT "auth-secret staging / cf-token staging with <VAR> set" (3 vars × 2 modes): "prints exactly 'fail start other'", "no tool ran" | **red shown**; passing |
| Fix 3 near miss: each variable set but empty does not stop the run | SPT "auth-secret staging, near miss: <VAR> set but empty" (full happy path) | passing |
| Fix 4: `secret-pipe.sh` is executable | SPT "secret-pipe.sh is executable (-x), so the runbook's direct call runs" | **red shown** (`-rw-r--r--`); passing after `chmod +x` |
| Fix 4: `secret-pipe.test.sh` and the probes executable | none | not written, by design: the probes are called as `bash <file>`, so the mode bit changes nothing; only `secret-pipe.sh` must be called directly (SPT pins its `-x` and, since review loop 3, its `#!/bin/bash -p` line). `secret-pipe.test.sh` was made executable in review loop 3 so it runs as `e2e/staging/setup/secret-pipe.test.sh`; it needs no `-p` |

### Review loop 1 on `secret-pipe.sh`, findings 1 to 6 (2026-12-04, for Y8)

Red: the pristine script against the final T10 gives **1724 passed, 477 failed**. Every failure is on a new check: one old check, Y8b "otherwise only as CLOUDFLARE_API_TOKEN", went red when the env(1) stub was added. That stub now treats env(1)'s environment as the environment of the command it execs, and env(1)'s argv still counts. Green: **T10 1961 passed, 0 failed**. P48 34/34, P48c 19/19, P48d PASS, vitest deploy-scripts + deploy-workflow 425/425. Mutants of the fixed script, each caught: second clipboard read in gh-set (16 fail), no `CF_API_BASE_URL` in the guard (8), no `GH_HOST` (8), `ghc` without `scrub` (33), `wr` without `scrub` (29), no exported-name guard (18), no account pin in `wr` (28), metrics not off (27), no `unset T` after gh-set (1, lint), the old loose account match in `classify` (3), token as `env -i … CLOUDFLARE_API_TOKEN="$T"` on env(1)'s argv (34: 23 argv, plus lint).

| Case | Covered by | Status |
|---|---|---|
| F1: the clipboard is read exactly once (cf-token) | SPT "pbpaste ran exactly once (finding 1)" in every cf-token happy case; lint "pbpaste runs on N lines" (whole text; near miss: one line) | **red shown**; passing |
| F1: a clipboard that changes after read 1, 2 or 3 does not matter: gh stores the value both wrangler checks saw, which is the first read | SPT "cf-token staging, the clipboard changes after read N (TOCTOU)" N = 1, 2, 3: "the value gh stored equals the value own and cross checked, and is the first read", "the swapped clipboard value reaches no child (stdin, argv, env) and no output" | **red shown** (3 + 3); passing |
| F1: T is never exported, echoed or written to a file, and is only used as the read, `printf %s "$T" \|`, `( scrub; CLOUDFLARE_API_TOKEN="$T" … exec ./node_modules/.bin/wrangler` and `unset T` | lint "token variable T used outside the allowed forms" with 23 bad cases (`export T`, `echo "$T"`, `printf %s "$T"` without a pipe, into a file, `--body "$T"`, a prefix without `scrub`, on `env -i`, on `gh`, `local -x`/`declare -x`/`readonly`, `T+=`, other read forms) and near misses (the allowed forms, `$TARGET`, `TARGET=`, `TT=`, `OUT=`, `TERM`) | passing (lint self-test); the script text passes |
| F1: `unset T` after gh-set and in the EXIT trap | lint "T is read but unset only N time(s)" (multi-line self-test: 1 unset flagged, 2 pass) | passing; mutant m6 caught. Behaviour: not observable from outside (T is never exported), so lint only |
| F1/Q21: the token is on no command line, env(1) included | SPT "neither canary is on any child's argv (every stub, env(1) included; Q21)" in every case: the `env` stub records argv, then execs `/usr/bin/env` | passing; mutant m8 caught (23). Not `ps` itself: a stub records argv as exec'd, which is what `ps` shows |
| F2: `CF_API_BASE_URL`, `CF_ACCOUNT_ID` stop the script | SPT "<mode> with CF_API_BASE_URL / CF_ACCOUNT_ID set" (both modes): `fail start other`, no tool ran; P48 K3 (real wrangler control follows `CF_API_BASE_URL`; the script refuses it, no stub request) | **red shown**; passing |
| F3a: `CF_API_TOKEN`, `CF_API_KEY`, `CF_EMAIL`, `CLOUDFLARE_API_KEY`, `CLOUDFLARE_EMAIL`, `CLOUDFLARE_API_TOKEN`, `GH_HOST`, `GH_ENTERPRISE_TOKEN`, `GITHUB_ENTERPRISE_TOKEN`, `GH_TOKEN`, `GITHUB_TOKEN`, `HTTP_PROXY`, `HTTPS_PROXY`, `ALL_PROXY`, `http_proxy`, `https_proxy`, `all_proxy`, `NODE_OPTIONS`, `NODE_EXTRA_CA_CERTS`, `NODE_TLS_REJECT_UNAUTHORIZED` each stop the script | SPT "<mode> with <VAR> set", one case per variable per mode (44 cases): `fail start other` exactly, no tool ran; P48 K2 (outside `CLOUDFLARE_API_TOKEN`, real wrangler) | **red shown**; passing |
| F3a, existing list kept: `CLOUDFLARE_API_BASE_URL`, `CLOUDFLARE_ACCOUNT_ID`, `WRANGLER_CACHE_DIR`, `WRANGLER_LOG`, `WRANGLER_LOG_SANITIZE`, `DEBUG`, xtrace | existing SPT cases, unchanged | passing |
| F3a near miss: set but empty does not stop the run | SPT "auth-secret staging, near miss: GH_HOST / HTTPS_PROXY / CLOUDFLARE_API_TOKEN / NODE_OPTIONS set but empty" (full happy path) | passing. The brief says "is set"; the script uses set and not empty, as fix 3 does (the empty-value near misses for fix 3 are pinned). An empty value cannot redirect, and `scrub` drops it anyway |
| F3b: gh and wrangler children get only PATH HOME USER LOGNAME TMPDIR LANG TERM, plus bash's own PWD/SHLVL/_/OLDPWD; wrangler also gets `CLOUDFLARE_ACCOUNT_ID`, `WRANGLER_LOG_PATH`, `WRANGLER_SEND_METRICS`; `CLOUDFLARE_API_TOKEN` only on deployments list | SPT "gh and wrangler children get only the allow-list plus the script's own variables (finding 3b)" in every case (stubs now read their settings from a sink file, so the recorded env is exactly what the script passed) | **red shown** (72); passing |
| F3b: a variable not on the allow-list (`FOO_PROXY_TEST`, `GH_HOSTNAME_T10`) is not refused and reaches no child | SPT "<mode>, near miss: FOO_PROXY_TEST / GH_HOSTNAME_T10 set (not on the deny-list)": full happy path plus "reaches no gh or wrangler child", both modes; P48 L (outside `CLOUDFLARE_ENV=production` does not reach real wrangler: every request names `cimelia-inventory-staging`) | **red shown**; passing |
| F3b: names bash cannot unset (`FOO.PROXY_T10`, `T10-DASH`) stop the script, because `scrub` could not remove them | SPT "<mode> with the exported name <N> (not an identifier, or BASH_FUNC_)", both modes | **red shown**; passing. **Corrected in review loop 3:** the `BASH_FUNC_t10f%%=x` case passed for the wrong reason (`x` is not a function body, so bash imported nothing and `compgen -e` happened to list the name); a real exported function was never refused. It stays as a case, now refused by the environment check (`/usr/bin/env -0`); real function bodies are the loop-3 rows below. `scrub`'s own `\|\| exit 1` for a readonly exported variable: probed in bash 3.2 (RESULTS-T6.md P48d), no T10 case: the harness cannot export a readonly variable into the script |
| F3b probe: gh's keychain login and wrangler's OAuth login work under the allow-list | P48d (RESULTS-T6.md), the two read-only calls | **passing** (login and one account id recorded) |
| F4: auth-secret mode pins `CLOUDFLARE_ACCOUNT_ID` | SPT "every wrangler call has CLOUDFLARE_ACCOUNT_ID=<literal> (finding 4)" in every case; "auth-secret staging, account pinned": whoami, both secret list calls and secret put (4 calls); P48 I (two accounts: six ok lines, secret on the literal account) | **red shown**; passing |
| F4 side effect: `classify` matches the account only as a JSON `"id": "<literal>"` | SPT "auth-secret, whoami shows another account" (existing case; it went green wrongly once the stub's env echo held the pinned literal, so it acted as the red) | passing; mutant m7 caught (3) |
| F5: `WRANGLER_SEND_METRICS=false` on every wrangler call | SPT "every wrangler call has WRANGLER_SEND_METRICS=false (finding 5)" in every case with a wrangler call | **red shown** (64); passing |
| F6: the clipboard is not cleared on a start refusal (on purpose) | none | not written, by decision: a negative behaviour the brief keeps on purpose, and the planner documents it in A8. No existing check asserts clearing on `fail start` |
| P48 case I note (two accounts, `fail pre-secret other`) | P48 I now asserts the pass | updated: the note is gone, see RESULTS-T6.md |

### Review loop 3 on `secret-pipe.sh`: exported functions, BASH_ENV, SHELLOPTS, an outside T (2026-12-04, for Y8)

Red: the unchanged script against the new T10 gives **2712 passed, 96 failed**, every failure on a new check (and the new shebang check). Green: **T10 2748 passed, 0 failed**. P48 34/34 (14:39:55Z, runs the script directly now), P48c 19/19 (14:39:23Z), vitest deploy-scripts + deploy-workflow 425/425. T10 now runs the script directly (`-` in `run`), so its shebang applies; only cases that name an interpreter use one. The script holds no bash-4 syntax: /bin/bash 3.2.57 runs every case. Mutants (each a scratch copy, diffed against the fixed script): shebang `#!/bin/bash` (276 fail), no `$-` check (8), no `BASH_FUNC_` prefix rule (10), no `BASH_FUNC_`/name rule at all (52), no `SHELLOPTS` rule (11), no first `unset T` (6), no `BASH_ENV`/`ENV`/`T` value rule (24), no `unset BASH_ENV ENV` (2), no -p and no `$-` check (17), no `compgen -A function` check (0: an equivalent mutant, see the last row).

| Case | Covered by | Status |
|---|---|---|
| 1a: shebang is `#!/bin/bash -p` (absolute, -p) | SPT "secret-pipe.sh starts with '#!/bin/bash -p'"; every direct-run case (mutant without -p: 276 fail) | **red shown**; passing |
| 1b: `bash secret-pipe.sh` (no -p) gives `fail start other` | SPT "<mode> run as 'bash secret-pipe.sh' (no -p; review loop 3)", both modes: exactly `fail start other`, no tool, no hook | **red shown**; passing |
| 1b: `bash -x` still refused; `/bin/bash -p -x` refused by the trace check alone | SPT "auth-secret under bash -x", "auth-secret under /bin/bash -p -x" | passing |
| 1b near miss: `/bin/bash -p secret-pipe.sh` is not refused | SPT "auth-secret staging via /bin/bash -p (near miss: -p kept)" (six ok lines) | passing |
| 1c: valid exported `uname` function (runs in every stub, as in wrangler's sh shim) | SPT "<mode> with BASH_FUNC_uname%% exported": `fail start other`, no tool, no hook file, no child holds a `BASH_FUNC_` entry | **red shown** (hook ran in children); passing |
| 1c: valid exported `printf` function (the builtin the token goes through) | SPT "<mode> with BASH_FUNC_printf%% exported": same checks | **red shown** (hook got the arguments); passing |
| 1c: `BASH_ENV` hook file writes a canary | SPT "<mode> with BASH_ENV exported": no `hook-bashenv-*` file, no child holds `BASH_ENV` | **red shown** (hook ran at start); passing |
| 1c: `ENV` hook file | SPT "<mode> with ENV exported" | **red shown**; passing |
| 1c: `SHELLOPTS=allexport` (and the old `SHELLOPTS=xtrace` case) | SPT "<mode> with SHELLOPTS exported"; "auth-secret with SHELLOPTS=xtrace" | **red shown** (allexport; xtrace was already refused by the trace check); passing |
| 1c: a normal direct run is not refused (bash sets `SHELLOPTS` itself but does not export it; the check reads only the environment) | every SPT happy case (direct run), e.g. "auth-secret staging, Worker not created yet", "cf-token staging"; P48 G, G2, I, J, L | passing |
| 1c: `BASH_FUNC_t10f=1` (a valid identifier) refused by the prefix rule | SPT "<mode> with the exported name BASH_FUNC_t10f (not an identifier, or BASH_FUNC_)" | **red shown**; passing |
| 1c near misses: `BASH_FUNCX=1`, `SHELLOPTSX=1`, `ENVIRONMENT=t10`, `TT=1`, `T10=1` exported | SPT "cf-token staging, near miss: <v> exported" (full happy path) | passing |
| 1c, finding 3: exported but empty `BASH_ENV=`, `ENV=` do not refuse, and reach no child | SPT "cf-token staging, near miss: BASH_ENV= / ENV= exported" | **red shown** (child held it); passing |
| 1d: wrong comment (script L51-52) and P48d claim | script comment above `scrub`'s layer b; RESULTS-T6.md P48d "Correction" | corrected |
| 1e: no canary and no hook anywhere | SPT "no hook ran" and "no child (stubs, grep/awk/tr) holds T, BASH_ENV, ENV, SHELLOPTS, BASHOPTS or a BASH_FUNC_ entry" in every case (`common`); grep, awk and tr are recorded by pass-throughs | passing |
| 2: exported non-empty `T` gives `fail start other`, no child sees `T` | SPT "<mode> with T exported (review loop 3)" | **red shown**; passing |
| 2: `unset T` before use: an exported empty `T=` does not refuse, and the token never reaches grep/awk through it | SPT "cf-token staging, near miss: T= exported" (mutant without the first `unset T`: 6 fail, the token in grep's and awk's env) | **red shown**; passing |
| 5: runbook form (direct call) in T10 and the probes | T10 `run` "-"; P48 `runpipe` now `./e2e/staging/setup/secret-pipe.sh` | done |
| `compgen -A function` check at start | none | not written: unreachable with the current shebang (`-p` imports no function; without `-p` the `$-` check refuses first). Kept as defence in depth; mutant survives as equivalent |
| `bash secret-pipe.sh` with a BASH_ENV hook or an exported `printf`/`exit` function | none | not written: not defendable in the script (BASH_ENV runs before line 1; a function can replace `printf`/`exit` in the refusal itself). The runbook's direct call is the control; T10 pins the refusal without hooks |

### P30-live: `classify` reads the live 403 refusal as auth-refused (2026-12-04, for Y8)

Red: the unchanged script against the new T10 gives **2930 passed, 10 failed** (cross printed `fail cross-production other`; own printed `fail own-staging other`). Green: **T10 2940 passed, 0 failed**. Mutant `r403a || r403b` (one line enough): 18 fail, all six near misses caught.

| Case | Covered by | Status |
|---|---|---|
| live 403 text (plain) on cross → `ok cross-production`, then gh-set, readback, clipboard | SPT "cf-token staging, cross gets the live 403 text (plain)" (full `token_happy`) | **red shown**; passing |
| live 403 text with ANSI (as wrangler prints it piped) | SPT "cf-token staging, cross gets the live 403 text (ANSI, as piped)"; "cf-token production, cross gets the live 403 text for the staging Worker (ANSI)" | **red shown**; passing |
| near misses → `other`: other env's Worker in the path; other account id; no closing dot; only the request line; only the "No access" line; `/settings` instead of `/deployments` | SPT "cf-token staging, near miss: cross 403 text variant f403-otherw / -acct / -nodot / -only1 / -only2 / -settings" | passing; each caught by the `||` mutant |
| order unchanged: own refused with the 403 text stops before cross and gh | SPT "cf-token staging, own gets the 403 text: refused before cross" | **red shown** (was `other`); passing |
| `[code: 10000]` / "Authentication error" still auth-refused; not-found rules unchanged | existing SPT cases (default `auth` stub, `nf-*`, `notfound`, `code`) | passing |
| the live text itself | P30-live in `e2e/staging/probes/RESULTS-T6.md` (run by the chief) | recorded; tester did not see the live output |

### Plan rev 7.6 (App. A8): rate limit / 5xx on cross, more start guards (2026-12-04, after Y8 passed live)

Written after the code: **red not shown: code landed first**. Green: **T10 3072 passed, 0 failed**. Mutation check instead (one combined mutant: `classify` takes the request line alone; the `seen_path` refusal removed; `BASHOPTS` dropped from the start pattern): 32 fail, each new case caught (429: 6, 5xx: 6, BASHOPTS: 10, no PATH: 4); file restored (`cmp`).

| Case | Covered by | Status |
|---|---|---|
| cross: request-failed line then `[code: 10429]` (rate limit) → `fail cross-<env> other`, no gh set | SPT "cf-token staging / production, cross gets the request line then f403-429" | passing; red not shown: code landed first (mutant caught) |
| cross: request-failed line then a 5xx message → `fail cross-<env> other`, no gh set | SPT "cf-token staging / production, cross gets the request line then f403-5xx" | passing; red not shown: code landed first (mutant caught) |
| start: exported `BASHOPTS` → `fail start other`, clipboard untouched (no pbpaste/pbcopy, no tool) | SPT "<mode> with BASHOPTS exported (rev 7.6)", both modes, via `refused_at_start` | passing; red not shown: code landed first (mutant caught) |
| start: name that is not an identifier → `fail start other`, clipboard untouched | SPT "<mode> with the exported name FOO.PROXY_T10 / T10-DASH (not an identifier, or BASH_FUNC_)" (existing, review loop 3) | passing |
| start: no `PATH` in the environment → `fail start other`, clipboard untouched | SPT "<mode> with no PATH in the environment (rev 7.6)" (`T10_NO_PATH=1`), both modes | passing; red not shown: code landed first (mutant caught) |
| `p48c-config.sh` header describes the `scrub`/`wr` form | comment L3-10; notes that the probe's own runner still uses `env -u` (same argv and cwd, so the same config lookup) | done |

## Not written (summary)

- None for T6 P1/P43, P5/P5b, P6/P20b/P20c, P12, P34: written and passing on 2026-12-04
  (`p1-build.sh`, `p5-secrets-d1.sh`, `p6-deploy.sh`, `p12-cross-token.sh`, `p34-install.sh`; RESULTS-T6.md).
  A3/A4, "plain `build` gives no target" included, are covered by `p1-build.sh`.
- Nothing in `test/` drives the default certs fetcher against a real socket (no network in unit tests); L9f is the
  end-to-end check of the cache counts through the stub.

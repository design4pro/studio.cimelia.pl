# Auto-deploy for Cimelia Studio (draft, revision 4)

Status: **active.** The workflow is `.github/workflows/deploy.yml` (with `ci.yml`). Written by `deployer` in phase `preflight`; the text below is the design it came from.
It lands in its own PR **after release 1** (PR #1, migrations 0001 and 0002, released manually). Do not add any of it to `feat/studio-catalog-foundation`.

**Review status:** revision 4. Verifier PASS (loop 4). Security-auditor: medium, only for accepted risk N2 (section 6a). Two edits were made after that review, to be covered by the fixtures in 2e: (1) the REPLACE hard block now matches `OR REPLACE` or `REPLACE INTO` anywhere in a statement, including `UPDATE OR REPLACE` and `WITH … INSERT OR REPLACE`; (2) the REPLACE note and the `SELECT 1` no-op note were updated to cite verification.

Revision 2 addressed the verifier and security-auditor findings from loop 1: token scope, cascade deletes, a fail-closed guard, smoke URLs, a route allowlist, required repo protection, and the JSONC check in CI.

User decisions (verbatim): "GitHub Action (Recommended)", "Yes, migrate first (Recommended)", "Merge is the approval (Recommended)", "After release 1 (Recommended)".

Facts checked on 2026-12-03:
- **Repo:** `design4pro/studio.cimelia.pl`, default branch `main`. The repo root is `studio/`, so every path below is relative to `studio/`.
- **Tooling:** local wrangler is `4.170.0` (lockfile). `pnpm run deploy` runs `react-router build && wrangler deploy`.
- **Node 20 actions:** current `ci.yml` uses `actions/checkout@v4`, `actions/setup-node@v4` and `pnpm/action-setup@v4`. Each declares `using: node20`.
- **JSONC parser:** `jsonc-parser` is not a dependency (`pnpm why jsonc-parser` prints nothing). `typescript` (`^5.9.3`, devDependency) is one, and `ts.parseConfigFileTextToJson` parses `wrangler.jsonc`, comments included. Tried locally: it returns `routes: ["inventory.cimelia.pl"]` and `secrets.required: ["BETTER_AUTH_SECRET"]`.
- **Production endpoints today** (read-only GETs):

  | Path | Result |
  |---|---|
  | `/` | 302 |
  | `/.well-known/oauth-authorization-server` | 404 |
  | `/.well-known/oauth-authorization-server/api/auth` | 200, `issuer` = `https://inventory.cimelia.pl/api/auth` |
  | `/.well-known/oauth-protected-resource/mcp` | 200 |
  | `/mcp` | 401, with `WWW-Authenticate: Bearer resource_metadata=...` |

- **Referential actions:** the migrations hold 24 foreign keys with a referential action: 19 `ON DELETE cascade` and 5 `ON DELETE set null` (none use `set default`). Grep of `migrations/*.sql` on 2026-12-03 found these parent tables:

  | Parent table | Keys |
  |---|---|
  | `user` | 12 cascade |
  | `oauth_client` | 4 cascade |
  | `item` | 1 cascade |
  | `oauth_refresh_token` | 1 cascade |
  | `oauth_resource` | 1 cascade |
  | `session` | 2 set null |
  | `category` | 1 set null |
  | `location` | 1 set null |
  | `bead` | 1 set null |

- **Migrations table:** wrangler's default migrations table is `d1_migrations` (`DEFAULT_MIGRATION_TABLE` in `wrangler-dist/cli.js`, 4.170.0). `wrangler.jsonc` sets no `migrations_table`.
- **Drizzle metadata:** Drizzle keeps `migrations/meta/_journal.json` and `migrations/meta/NNNN_snapshot.json` next to the SQL.
- **Custom domains on every deploy:** in wrangler 4.170.0, each deploy with a custom domain sends `PUT .../domains/records` without checking first whether anything changed (`publishCustomDomains` in `cli.js`).
- **Built config:** after `pnpm run build`, `.wrangler/deploy/config.json` contains `{"configPath":"../../build/server/wrangler.json"}`.
- **GitHub plan:** the org is on GitHub Team, so rulesets work on this private repo. `main` has no protection today.

## 0. Read first: merging the auto-deploy PR is itself a production deploy

`workflow_run` "will only trigger a workflow run if the workflow file exists on the default branch" ([GitHub: workflow_run](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_run), verified).

When the PR that adds `deploy.yml` is merged:
1. CI runs on the merge commit on `main`.
2. CI succeeds, which fires `Deploy`.
3. `Deploy` migrates and deploys **that merge commit to production**.

Everything in section 4 must exist before that merge:
- the token;
- the `production` environment;
- both secrets;
- the bot account and its token (4e);
- the ruleset (4c);
- CODEOWNERS (4d).

If any of these is missing, the first run fails at a step that needs it. The secret check runs before any migration, so a missing token or secret stops the run with nothing changed.

## 1. Trigger: `workflow_run` of CI

Chosen: a separate `deploy.yml`, triggered by `workflow_run` of `CI`. The job runs only when CI succeeded, the event was a `push`, the branch is `main` and the run came from this repo.

Why not one workflow with `needs`:
- `ci.yml` uses `cancel-in-progress: true`. The next push to `main` could cancel a deploy between `migrations apply` and `deploy`.
- The token would sit in a file that runs on every `pull_request`.

What `workflow_run` does, from the same GitHub page (verified):
- "A workflow run is triggered regardless of the conclusion of the previous workflow". So the job checks `conclusion == 'success'`.
- `GITHUB_SHA` is the "Last commit on default branch". So the job checks out `workflow_run.head_sha`, the commit CI tested.
- "The workflow started by the `workflow_run` event is able to access secrets and write tokens". CI runs on fork PRs too, so the job also checks `event == 'push'`, `head_branch == 'main'` and that the head repository is this repo.

## 2. Proposed files

### 2a. `.github/workflows/deploy.yml`

```yaml
name: Deploy

# Runs after CI finishes on main and deploys the exact commit CI tested.
# The merge to main is the approval (user decision). See docs/deploy/auto-deploy.md in the parent folder.
on:
  workflow_run:
    workflows: [CI]
    types: [completed]
    branches: [main]

# One deploy at a time. Never cancel a running deploy (migrations may be mid-flight).
concurrency:
  group: deploy-production
  cancel-in-progress: false
  queue: max

permissions:
  contents: read

defaults:
  run:
    shell: bash   # bash -eo pipefail {0}: a failing command anywhere in a pipe fails the step

jobs:
  deploy:
    if: >-
      github.event.workflow_run.conclusion == 'success' &&
      github.event.workflow_run.event == 'push' &&
      github.event.workflow_run.head_branch == 'main' &&
      github.event.workflow_run.head_repository.full_name == github.repository
    runs-on: ubuntu-latest
    timeout-minutes: 20
    environment:
      name: production
      url: https://inventory.cimelia.pl
    # No Cloudflare credentials at job level. Only the wrangler steps get them.
    env:
      HEAD_SHA: ${{ github.event.workflow_run.head_sha }}
      DB_NAME: cimelia-inventory
      SITE: https://inventory.cimelia.pl
      ALLOWED_HOSTS: inventory.cimelia.pl studio.cimelia.pl
      WRANGLER_SEND_METRICS: "false"
    steps:
      # If main has moved on, skip: the newer commit's own run deploys everything,
      # and an older commit must never land after a newer one.
      - name: Skip stale commit
        id: stale
        env:
          GH_TOKEN: ${{ github.token }}
        run: |
          tip=$(gh api "repos/$GITHUB_REPOSITORY/commits/main" --jq .sha)
          if [ "$tip" != "$HEAD_SHA" ]; then
            echo "main is at $tip, this run is for $HEAD_SHA. Skipping." | tee -a "$GITHUB_STEP_SUMMARY"
            echo "skip=true" >> "$GITHUB_OUTPUT"
          fi

      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        if: steps.stale.outputs.skip != 'true'
        with:
          ref: ${{ github.event.workflow_run.head_sha }}
          persist-credentials: false

      - uses: pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115 # v6.1.1
        if: steps.stale.outputs.skip != 'true'
        with:
          version: 11

      # No `cache: pnpm`: a deploy job never restores a cache that PR runs could have written.
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        if: steps.stale.outputs.skip != 'true'
        with:
          node-version: 24

      - name: Install (no token)
        if: steps.stale.outputs.skip != 'true'
        run: |
          test -z "${CLOUDFLARE_API_TOKEN:-}" || { echo "::error::token must not reach install"; exit 1; }
          pnpm install --frozen-lockfile

      # Before anything remote: routes may only name Studio hostnames.
      # In a non-TTY run (CI), wrangler sets override_existing_dns_record and
      # override_existing_origin on custom domains, so a wrong hostname would take over that DNS record.
      - name: Check route allowlist and migration layout (source config)
        if: steps.stale.outputs.skip != 'true'
        run: |
          node .github/scripts/wrangler-config-check.mjs routes $ALLOWED_HOSTS
          node .github/scripts/wrangler-config-check.mjs migrations

      - name: Build (no token)
        if: steps.stale.outputs.skip != 'true'
        run: |
          test -z "${CLOUDFLARE_API_TOKEN:-}" || { echo "::error::token must not reach build"; exit 1; }
          pnpm run build

      # wrangler deploy and wrangler d1 read the built config, not wrangler.jsonc.
      # Check it before any remote step: routes, and that migrations_dir resolves
      # to this repo's migrations/ with no migrations_table / migrations_pattern.
      - name: Check built config (routes, migrations)
        if: steps.stale.outputs.skip != 'true'
        run: |
          built=$(node -e 'const p=require("path");const r=".wrangler/deploy/config.json";const c=JSON.parse(require("fs").readFileSync(r,"utf8"));if(typeof c.configPath!=="string")process.exit(1);console.log(p.resolve(p.dirname(r),c.configPath))')
          echo "built config: $built"
          node .github/scripts/wrangler-config-check.mjs --config "$built" routes $ALLOWED_HOSTS
          node .github/scripts/wrangler-config-check.mjs --config "$built" migrations

      # Every secret in secrets.required must exist on the Worker, or deploy fails after migrating.
      - name: Check required secrets
        if: steps.stale.outputs.skip != 'true'
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
        run: |
          required=$(node .github/scripts/wrangler-config-check.mjs secrets)
          have=$(pnpm exec wrangler secret list --format json | sed -n '/^\[/,$p' | jq -r '.[].name')
          missing=$(comm -23 <(printf '%s\n' "$required" | sort -u) <(printf '%s\n' "$have" | sort -u))
          if [ -n "$missing" ]; then
            echo "::error::Secrets missing on the Worker: $missing. Nothing was migrated or deployed."
            exit 1
          fi

      - name: Record current version (for rollback)
        if: steps.stale.outputs.skip != 'true'
        id: before
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
        run: |
          prev=$(pnpm exec wrangler deployments status --json | sed -n '/^{/,$p' | jq -er '.versions[0].version_id')
          echo "version=$prev" >> "$GITHUB_OUTPUT"

      # Fail-closed migration guard (section 3).
      - name: Check pending migrations
        if: steps.stale.outputs.skip != 'true'
        id: pending
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
        run: |
          pnpm exec wrangler d1 migrations list "$DB_NAME" --remote > list.txt
          cat list.txt
          if grep -q 'No migrations to apply!' list.txt; then
            pending=""
          elif grep -q 'Migrations to be applied:' list.txt; then
            pending=$(grep -oE '[0-9]{4}_[A-Za-z0-9_]+\.sql' list.txt | sort -u)
            [ -n "$pending" ] || { echo "::error::migration table had no file names"; exit 1; }
            # Every data row of the table must be a well-formed name. Rows are the
            # lines after the header that start with a table border character.
            # (cli-table3 output; strip ANSI colours first; separator lines start with ├/┌/└.)
            rows=$(sed -E 's/\x1b\[[0-9;]*m//g' list.txt | sed -n '/Migrations to be applied:/,$p' | grep -E '^[│|]' | grep -vE '^[│|][[:space:]]*Name[[:space:]]*[│|]' | wc -l | tr -d ' ')
            names=$(printf '%s\n' "$pending" | grep -c .)
            if [ "$rows" -ne "$names" ]; then
              echo "::error::pending table has $rows rows but $names well-formed names"; exit 1
            fi
          else
            echo "::error::unrecognised 'migrations list' output"; exit 1
          fi
          node .github/scripts/migration-guard.mjs migrations $pending
          { echo "files<<EOF"; echo "${pending:-none}"; echo "EOF"; } >> "$GITHUB_OUTPUT"

      - name: Apply D1 migrations
        if: steps.stale.outputs.skip != 'true'
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
        run: pnpm exec wrangler d1 migrations apply "$DB_NAME" --remote

      # Runs only if every step above succeeded. Uses the build from the "Build (no token)" step.
      - name: Deploy
        if: steps.stale.outputs.skip != 'true'
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
          WRANGLER_OUTPUT_FILE_PATH: ${{ runner.temp }}/wrangler-output.ndjson
        run: |
          pnpm exec wrangler deploy --message "gh $GITHUB_RUN_ID ${HEAD_SHA:0:7}"
          ver=$(jq -r 'select(.type=="deploy") | .version_id' "$WRANGLER_OUTPUT_FILE_PATH" | tail -1)
          echo "VERSION_ID=$ver" >> "$GITHUB_ENV"

      - name: Smoke check
        if: steps.stale.outputs.skip != 'true'
        run: |
          code_of() { curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$1" || true; }
          wait_for() { # url, allowed codes regex
            local code
            for i in $(seq 1 12); do
              code=$(code_of "$1")
              if [[ "$code" =~ ^($2)$ ]]; then echo "ok $code $1"; return 0; fi
              sleep 5
            done
            echo "::error::$1 returned $code, expected $2"; return 1
          }
          wait_for "$SITE/" '200|302'
          wait_for "$SITE/.well-known/oauth-authorization-server/api/auth" '200'
          issuer=$(curl -sf --max-time 10 "$SITE/.well-known/oauth-authorization-server/api/auth" | jq -er .issuer)
          [ "$issuer" = "$SITE/api/auth" ] || { echo "::error::issuer is $issuer, expected $SITE/api/auth"; exit 1; }
          wait_for "$SITE/.well-known/oauth-protected-resource/mcp" '200'
          headers=$(curl -s -o /dev/null -D - --max-time 10 "$SITE/mcp")
          echo "$headers" | head -1 | grep -q ' 401' || { echo "::error::/mcp without token is not 401"; exit 1; }
          echo "$headers" | grep -qi '^www-authenticate:' || { echo "::error::/mcp 401 lacks WWW-Authenticate"; exit 1; }

      - name: Summary
        if: always() && steps.stale.outputs.skip != 'true'
        env:
          STATUS: ${{ job.status }}
          PREV: ${{ steps.before.outputs.version }}
          FILES: ${{ steps.pending.outputs.files }}
        run: |
          {
            echo "## Deploy $STATUS"
            echo "- Commit: \`$HEAD_SHA\`"
            echo "- Pending migrations at start: ${FILES:-unknown}"
            echo "- New version: \`${VERSION_ID:-not deployed}\`"
            echo "- Previous version: \`${PREV:-unknown}\`"
            echo ""
            echo "Rollback (code only; D1 is not rolled back; needs the user's yes):"
            echo '```'
            echo "pnpm --dir studio exec wrangler rollback $PREV --message \"rollback of $HEAD_SHA\""
            echo '```'
          } >> "$GITHUB_STEP_SUMMARY"
```

Notes on the workflow:
- **Token scope.**
  - `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` appear only on the five wrangler steps: secrets, version, migrations list, apply, deploy.
  - Install, build, both config checks and the smoke check run without them.
  - The `test -z` guards stop a later edit from moving the token back to job level.
  - `wrangler deploy` uses the output that `react-router build` already wrote (the vite plugin writes the deploy config to `.wrangler/deploy/config.json`), so no build runs while the token is present. Verified: the built `build/server/wrangler.json` has `no_bundle: true` and no `build` command (checked 2026-12-03), so `wrangler deploy` uploads the existing output without running a build.
- **Shell.** `shell: bash` runs as `bash --noprofile --norc -eo pipefail {0}` ([GitHub: workflow syntax, defaults.run.shell](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_iddefaultsrunshell); `unverified`, page not fetched in this revision).
- **Expressions.** Every `${{ }}` value used in a `run:` goes through `env`. `GITHUB_REPOSITORY` and `GITHUB_RUN_ID` are default runner variables. The only remaining `${{ }}` uses are in `if:`, `with:` and `env:`.
- **Concurrency.** `queue: max` is a documented key: "`max`: Up to 100 jobs or workflow runs can be `pending`", processed first in, first out, and it cannot be combined with `cancel-in-progress: true` ([GitHub: concurrency](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency), verified).
- **Migrations, then deploy.**
  - "If applying a migration results in an error, this migration will be rolled back, and the previous successful migration will remain applied". In CI, the confirmation step is skipped and the backup is still captured ([D1 wrangler commands](https://developers.cloudflare.com/d1/wrangler-commands/#d1-migrations-apply), verified).
  - In wrangler 4.170.0 the apply loop throws on the first failed migration, so later migrations are not attempted (read in `wrangler-dist/cli.js`).
  - A failed step skips `Deploy`.
- **List output.** The two strings checked, `✅ No migrations to apply!` and `Migrations to be applied:` followed by a table, are the only outputs of `d1 migrations list` in wrangler 4.170.0 (read in `wrangler-dist/cli.js`). Any other output fails the step.
- **Version ids.**
  - `WRANGLER_OUTPUT_FILE_PATH` makes wrangler write ND-JSON ([system environment variables](https://developers.cloudflare.com/workers/wrangler/system-environment-variables/), verified). The `deploy` entry carries `version_id`, and `deployments status --json` prints `versions[].version_id` (both read in `cli.js`, 4.170.0).
  - Whether wrangler prints a banner before the JSON is `unverified`; the `sed` strips anything before it.
- **Smoke check.** Uses the URLs that return the expected codes in production today (see Facts). The login page and the 411 checks stay manual, as read-only checks in the deployer's phase `record`.
- **No `cloudflare/wrangler-action`.** The lockfile wrangler runs through pnpm. `wrangler-action@v4.1.3` (`node24`; inputs `apiToken`, `accountId`, `command`, `packageManager`, `preCommands`…, [README](https://github.com/cloudflare/wrangler-action)) would put a third-party action next to the token.
- **Pins.** SHAs were resolved with `gh api repos/<action>/commits/<tag>` on 2026-12-03, and all of these actions declare `node24`.

### 2b. `.github/scripts/wrangler-config-check.mjs`
Parses `wrangler.jsonc` with TypeScript's JSONC parser (`typescript` is already a devDependency). Used by `deploy.yml` and `ci.yml`.

```js
// usage: node wrangler-config-check.mjs [--config <file>] routes <allowed host>...  -> exit 1 unless every route host is allowed
//        node wrangler-config-check.mjs secrets       -> print secrets.required, one per line
//        node wrangler-config-check.mjs [--config <file>] migrations
//                                                      -> exit 1 unless every D1 database's migrations_dir, resolved against the
//                                                         config file's folder, is ./migrations, with no migrations_pattern / migrations_table
//        node wrangler-config-check.mjs parse         -> exit 1 if the config does not parse
// --config defaults to wrangler.jsonc; pass the built build/server/wrangler.json to check what is deployed.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import ts from "typescript";

let argv = process.argv.slice(2);
let file = "wrangler.jsonc";
if (argv[0] === "--config") { file = argv[1]; argv = argv.slice(2); }
const { config, error } = ts.parseConfigFileTextToJson(file, readFileSync(file, "utf8"));
if (error || !config || typeof config !== "object") {
  console.error(`${file} does not parse:`, error ? ts.flattenDiagnosticMessageText(error.messageText, "\n") : "empty");
  process.exit(1);
}
const [mode, ...args] = argv;
if (mode === "parse") process.exit(0);
if (mode === "migrations") {
  const dbs = config.d1_databases ?? [];
  const want = resolve("migrations"); // run from studio/
  const bad = dbs.filter((d) => typeof d.migrations_dir !== "string"
    || resolve(dirname(file), d.migrations_dir) !== want
    || "migrations_pattern" in d || "migrations_table" in d);
  if (!dbs.length || bad.length) { console.error(`${file}: every d1_databases entry must have migrations_dir resolving to ${want}, and no migrations_pattern / migrations_table`); process.exit(1); }
  process.exit(0);
}
if (mode === "secrets") {
  const req = config.secrets?.required ?? [];
  if (!Array.isArray(req)) process.exit(1);
  console.log(req.join("\n"));
  process.exit(0);
}
if (mode === "routes") {
  const allowed = new Set(args.map((h) => h.toLowerCase()));
  const routes = [...(config.routes ?? []), ...(config.route ? [config.route] : [])];
  if (config.env) { console.error("named environments are not allowed in wrangler.jsonc"); process.exit(1); }
  const bad = routes
    .map((r) => (typeof r === "string" ? r : r?.pattern))
    .map((p) => String(p ?? "").toLowerCase().replace(/^https?:\/\//, "").split(/[/:]/)[0])
    .filter((h) => !allowed.has(h)); // also catches "", "*.cimelia.pl", "cimelia.pl", "www.cimelia.pl"
  if (bad.length) { console.error("route hosts not allowed:", bad.join(", ")); process.exit(1); }
  process.exit(0);
}
console.error("unknown mode"); process.exit(2);
```

The script runs twice in the deploy job, both times before any remote step:
- on `wrangler.jsonc`, right after install;
- on the built `build/server/wrangler.json` (resolved through `.wrangler/deploy/config.json`), right after Build. That is the file `wrangler deploy` and `wrangler d1` actually read. Its `migrations_dir` is `../../migrations`, which resolves to `studio/migrations` (checked 2026-12-03).

Why the allowlist matters: in wrangler 4.170.0, when stdout is not a TTY (as in CI), custom-domain publishing sets `override_existing_origin = true` and `override_existing_dns_record = true` (read in `wrangler-dist/cli.js`, the `if (!process.stdout.isTTY)` branch). So a `routes` entry for `cimelia.pl` or `www.cimelia.pl` would replace the records that point at the Shopify store, without a prompt. The check runs before any remote step.

### 2c. `.github/scripts/migration-guard.mjs`
Usage: `node migration-guard.mjs <migrationsDir> <pending file>...`. It exits 1 on any violation, a missing or misnamed file, or a parse problem.

```js
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, relative } from "node:path";

const [dir, ...pending] = process.argv.slice(2);
const NAME = /^\d{4}_[A-Za-z0-9_]+\.sql$/;
// Drizzle metadata is the only other content allowed under migrations/.
const META = /^meta\/(_journal\.json|\d{4}_snapshot\.json)$/;
const ACK_TEXT = "deploy-ack: destructive";

// Tokenise: drop string literals and comments, unquote identifiers, collapse whitespace.
// Returns the normalised SQL and whether a real line comment (at line start, outside any
// string) reads exactly "-- deploy-ack: destructive".
function scan(sql) {
  let out = "", i = 0, lineStart = true, ack = false;
  while (i < sql.length) {
    const c = sql[i], n = sql[i + 1];
    if (c === "-" && n === "-") {
      let e = sql.indexOf("\n", i); if (e < 0) e = sql.length;
      if (lineStart && sql.slice(i + 2, e).trim() === ACK_TEXT) ack = true;
      i = e; out += " "; continue;
    }
    if (c === "/" && n === "*") { const e = sql.indexOf("*/", i + 2); if (e < 0) throw new Error("unterminated /* comment"); i = e + 2; out += " "; lineStart = false; continue; }
    if (c === "'") { i++; for (;;) { if (i >= sql.length) throw new Error("unterminated string"); if (sql[i] === "'" && sql[i + 1] === "'") { i += 2; continue; } if (sql[i] === "'") { i++; break; } i++; } out += "''"; lineStart = false; continue; }
    const close = { '"': '"', "`": "`", "[": "]" }[c];
    if (close) { const e = sql.indexOf(close, i + 1); if (e < 0) throw new Error("unterminated identifier"); out += sql.slice(i + 1, e); i = e + 1; lineStart = false; continue; }
    if (c === "\n") lineStart = true; else if (!/\s/.test(c)) lineStart = false;
    out += c; i++;
  }
  return { sql: out.replace(/\s+/g, " ").trim(), ack };
}
const ident = (s) => s.replace(/^main\./i, "").toLowerCase();

let failed = false;
const fail = (msg) => { console.error("::error::" + msg); failed = true; };

// 1. Layout: every file under migrations/ (recursively) is a well-named .sql file at the top level,
//    or Drizzle metadata in meta/.
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
const files = walk(dir).map((f) => relative(dir, f).split("\\").join("/"));
for (const f of files) if (!NAME.test(f) && !META.test(f)) fail(`${dir}/${f}: not NNNN_name.sql at the top level and not Drizzle metadata`);
const sqlFiles = files.filter((f) => NAME.test(f)).sort();

// 2. Parents of every key with a referential action (CASCADE, SET NULL, SET DEFAULT).
//    Union of (a) a scan of all SQL migrations and (b) the latest Drizzle snapshot's foreign keys.
const parents = new Set();
const ACTION = /^(cascade|set null|set default)$/i;
for (const f of sqlFiles) {
  const { sql } = scan(readFileSync(join(dir, f), "utf8"));
  for (const m of sql.matchAll(/REFERENCES ([\w.]+) ?\([^)]*\)([^,;]*)/gi)) {
    if (/ON (DELETE|UPDATE) (CASCADE|SET NULL|SET DEFAULT)/i.test(m[2])) parents.add(ident(m[1]));
  }
}
const snaps = files.filter((f) => /^meta\/\d{4}_snapshot\.json$/.test(f)).sort();
if (sqlFiles.length && !snaps.length) fail(`${dir}/meta: no Drizzle snapshot found`);
if (snaps.length) {
  let snap;
  try { snap = JSON.parse(readFileSync(join(dir, snaps.at(-1)), "utf8")); } catch (e) { fail(`${snaps.at(-1)}: ${e.message}`); }
  const tables = snap?.tables;
  if (!tables || typeof tables !== "object") fail(`${snaps.at(-1)}: no tables`);
  else for (const t of Object.values(tables)) for (const fk of Object.values(t.foreignKeys ?? {})) {
    if (typeof fk?.tableTo !== "string") { fail(`${snaps.at(-1)}: foreign key without tableTo`); continue; }
    if (ACTION.test(fk.onDelete ?? "") || ACTION.test(fk.onUpdate ?? "")) parents.add(ident(fk.tableTo));
  }
}

const ALLOWED = [
  /^SELECT 1$/i,                  // the no-op used for hand-run migrations (section 3, rule 3)
  /^CREATE TABLE /i,
  /^CREATE (UNIQUE )?INDEX /i,
  /^ALTER TABLE [\w.]+ ADD (COLUMN )?(?!CONSTRAINT )/i,
  /^INSERT INTO (?!.*\bON CONFLICT\b)(?!.*\bDO UPDATE\b)/i, // plain INSERT only: no upsert, no OR REPLACE
];

for (const f of pending) {
  const p = join(dir, f);
  if (!NAME.test(f) || !existsSync(p)) { fail(`${f}: listed as pending but missing or misnamed in ${dir}/`); continue; }
  let res;
  try { res = scan(readFileSync(p, "utf8")); } catch (e) { fail(`${f}: ${e.message}`); continue; }
  const stmts = res.sql.split(";").map((s) => s.trim()).filter(Boolean);
  if (!stmts.length) { fail(`${f}: empty or comment-only; a hand-run no-op must contain 'SELECT 1;'`); continue; }
  for (const st of stmts) {
    // Hard blocks: no ack can override these.
    if (/\bd1_migrations\b/i.test(st)) { fail(`${f}: touches d1_migrations. Hard block.`); continue; }
    const drop = st.match(/^DROP TABLE (IF EXISTS )?([\w.]+)/i);
    if (drop && parents.has(ident(drop[2]))) {
      fail(`${f}: DROP TABLE ${drop[2]}: parent of a CASCADE/SET NULL/SET DEFAULT key; child rows would be deleted or nulled. Hard block; run by hand with the user's yes.`);
      continue;
    }
    // REPLACE deletes the conflicting row first, which fires the parent's ON DELETE actions.
    // Anywhere in the statement: INSERT OR REPLACE INTO, REPLACE INTO, WITH ... INSERT OR REPLACE INTO, UPDATE OR REPLACE.
    const replTargets = [...st.matchAll(/\b(?:OR REPLACE|REPLACE) INTO ([\w.]+)/gi), ...st.matchAll(/\bUPDATE OR REPLACE ([\w.]+)/gi)].map((m) => m[1]);
    const repl = replTargets.find((t) => parents.has(ident(t))) && [null, replTargets.find((t) => parents.has(ident(t)))];
    if (repl) { fail(`${f}: REPLACE into ${repl[1]}: parent of a referential-action key; replaced rows delete or null their children. Hard block.`); continue; }
    const ren = st.match(/^ALTER TABLE ([\w.]+) RENAME TO /i);
    if (ren && parents.has(ident(ren[1]))) { fail(`${f}: ALTER TABLE ${ren[1]} RENAME TO: parent of a referential-action key. Hard block.`); continue; }
    if (ALLOWED.some((re) => re.test(st))) continue;
    if (!res.ack) fail(`${f}: not on the allowlist and no '-- ${ACK_TEXT}' comment line: ${st.slice(0, 120)}`);
  }
}
if (failed) process.exit(1);
console.log(`migration guard ok: ${pending.length} pending; protected parents: ${[...parents].sort().join(", ")}`);
```

### 2d. Proposed `ci.yml` diff

```diff
--- a/.github/workflows/ci.yml
+++ b/.github/workflows/ci.yml
@@
 concurrency:
   group: ci-${{ github.ref }}
   cancel-in-progress: true

+permissions:
+  contents: read
+
 jobs:
   check:
     runs-on: ubuntu-latest
     timeout-minutes: 15
     steps:
-      - uses: actions/checkout@v4
+      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
+        with:
+          persist-credentials: false

-      - uses: pnpm/action-setup@v4
+      - uses: pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115 # v6.1.1
         with:
           version: 11

-      - uses: actions/setup-node@v4
+      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
         with:
           node-version: 24
           cache: pnpm

       - name: Install
         run: pnpm install --frozen-lockfile

+      - name: Check wrangler.jsonc
+        run: |
+          node .github/scripts/wrangler-config-check.mjs parse
+          node .github/scripts/wrangler-config-check.mjs routes inventory.cimelia.pl studio.cimelia.pl
+          node .github/scripts/wrangler-config-check.mjs migrations
+          node .github/scripts/wrangler-config-check.mjs secrets > /dev/null
+
+      - name: Check migrations (layout, and every file as if it were pending)
+        run: node .github/scripts/migration-guard.mjs migrations $(cd migrations && ls *.sql)
+
       - name: Typecheck
         run: pnpm typecheck
```

Notes on the diff:
- Keep `name: CI` and the job `check` exactly as they are. `deploy.yml` (`workflows: [CI]`) and the ruleset's required check depend on those names.
- The CI migration check runs the guard on every file, 0000 included, so a guard failure shows on the PR. This works long term because hand-run migrations are committed as the `SELECT 1` no-op (section 3, rule 3). The deploy guard still checks the real pending list.
- `cache: pnpm` stays in CI only.
- **v4 → v7 input names: verified.** At the pinned SHAs, each `action.yml` declares the inputs used here (read with `gh api repos/<action>/contents/action.yml?ref=<sha>` on 2026-12-03):
  - checkout: `ref`, `persist-credentials`;
  - setup-node: `node-version`, `cache`;
  - pnpm/action-setup: `version`.

  All three declare `using: node24`.

### 2e. Tests to add later (tester, under `test/`)
Run `migration-guard.mjs` against fixture directories. I checked the rows marked (✓) in memory against the script's own `scan`/allowlist logic on 2026-12-03. The fixture files themselves are still to be written.

**Must fail without the ack:**
- `DROP/**/TABLE x` (✓ split-comment class)
- `DELETE` and `FROM` on separate lines (✓)
- `UPDATE t` and `SET a=1` on separate lines (✓)
- `ALTER TABLE t DROP col` (✓)
- `REPLACE INTO t VALUES (1)` (✓)
- `INSERT OR REPLACE INTO t ...` (✓)
- `DROP VIEW v` (✓)
- `DROP TRIGGER tr` (✓)
- `PRAGMA foreign_keys=OFF`
- `ALTER TABLE design RENAME TO d2` (not a parent, so it passes once acked ✓)
- Upserts: `INSERT INTO t(a) VALUES(1) ON CONFLICT(a) DO UPDATE SET a=2` (✓), and `ON` / `CONFLICT DO NOTHING` split across lines (✓)
- A statement hidden after a string that contains `--`: `INSERT INTO t VALUES('--'); DROP TABLE x;`
- **Ack inside a string literal:** `INSERT INTO t VALUES('` + newline + `-- deploy-ack: destructive` + newline + `'); DROP TABLE design;`. The ack must not count (✓).
- **Ack as a trailing comment:** `DROP TABLE design; -- deploy-ack: destructive`. It is not at the start of a line, so it does not count (✓).

**Must fail even with the ack** (hard block):
- `DROP TABLE category` (✓)
- `` DROP TABLE `bead` `` (✓)
- `DROP TABLE "user"`
- `DROP TABLE IF EXISTS main.oauth_client`
- `DROP TABLE location`
- `DROP TABLE session`
- A Drizzle-style rebuild of `item`
- `` ALTER TABLE `user` RENAME TO u2 `` (✓)
- `ALTER TABLE category RENAME TO c2`
- `DELETE FROM d1_migrations` (✓)
- `INSERT INTO d1_migrations (name) VALUES ('0099_x.sql')`
- `UPDATE "d1_migrations" SET name = 'x'`

**Layout failures:**
- `migrations/extra/0003_x.sql`
- `migrations/0003-bad-name.sql`
- `migrations/notes.txt`
- `migrations/meta/other.json`
- `migrations/.DS_Store`. `.DS_Store` is gitignored (`.gitignore:1`, checked with `git check-ignore`), so it never reaches CI. But Finder can create one in a local checkout, and then a local run of the guard fails until you delete it. That is intended.
- A pending name with no file on disk (✓)
- A file that is empty, or contains only comments (✓)
- No `meta/NNNN_snapshot.json` while `.sql` files exist

**Must fail even with the ack (REPLACE on a parent):**
- `REPLACE INTO user VALUES (...)` (✓)
- `` INSERT OR REPLACE INTO `category` VALUES (...) `` (✓)
- `INSERT OR REPLACE INTO main.session ...`
- `UPDATE OR REPLACE user SET id = 'x' WHERE ...`
- `WITH s AS (SELECT 1) INSERT OR REPLACE INTO bead SELECT ...`
- A parent known only from the snapshot: a fixture whose SQL has no `REFERENCES` clause but whose latest snapshot has `onDelete: "set null"` to `tag`, then `DROP TABLE tag`.

**Must pass with the ack:**
- `REPLACE INTO design VALUES (...)`. `design` is not a parent (✓).

**Must pass:**
- The real `migrations/` (0000–0002, plus `meta/_journal.json` and `meta/*_snapshot.json`) (✓, run 2026-12-03, exit 0). Note that 0001 has `ALTER TABLE item ADD bead_id ... REFERENCES bead(id)` with no `COLUMN` keyword.
- A file with only `-- applied by hand ...` and `SELECT 1;` (✓).
- `DROP TABLE design` with the ack on its own line (✓ on 2026-12-03, when `design` was not a referenced parent). Since 0003 `design` is one (see below), so the guard refuses it now: `test/deploy-scripts.test.ts` expects `DROP TABLE design: parent`.

The guard reported protected parents for the real directory (0000–0002, 2026-12-03): bead, category, item, location, oauth_client, oauth_refresh_token, oauth_resource, session, user. With 0003 it reports ten, with `design` added (`test/deploy-scripts.test.ts`): bead, category, design, item, location, oauth_client, oauth_refresh_token, oauth_resource, session, user.

## 3. Migration safety rules

1. **Allowlist.** Pending migrations may contain only:
   - `CREATE TABLE`
   - `CREATE [UNIQUE] INDEX`
   - `ALTER TABLE … ADD [COLUMN]`
   - plain `INSERT INTO`, with no `ON CONFLICT` and no `DO UPDATE`
   - `SELECT 1`, the no-op from rule 3

   Anything else needs the ack: a comment line that reads exactly `-- deploy-ack: destructive`, at the start of a line and outside any string literal, added by a person in the PR. "Anything else" includes DROP, DELETE, UPDATE, upserts, RENAME, REPLACE, PRAGMA, views and triggers. Comments, string contents and line breaks are removed before matching.
2. **Hard blocks, no ack.**
   - **Which statements:**
     - `DROP TABLE` of a parent table;
     - `ALTER TABLE <parent> RENAME TO`;
     - `REPLACE INTO` or `INSERT OR REPLACE INTO` a parent table. REPLACE deletes the conflicting row before it inserts the new one, so the parent's ON DELETE actions fire on its children (verified in SQLite: REPLACE nulls SET NULL children). `UPDATE OR REPLACE` and `WITH … INSERT OR REPLACE` are caught too: the guard looks for `OR REPLACE` or `REPLACE INTO` anywhere in the statement;
     - any statement that names `d1_migrations`.

     A *parent table* is the parent of any foreign key with a referential action (`ON DELETE|UPDATE CASCADE`, `SET NULL` or `SET DEFAULT`). Today that means `user`, `oauth_client`, `item`, `oauth_refresh_token`, `oauth_resource`, `design` (cascade) and `session`, `category`, `location`, `bead` (set null). The guard builds the set from two sources and uses their union:
     - a scan of every SQL migration;
     - the latest `migrations/meta/NNNN_snapshot.json`, where each key with `onDelete`/`onUpdate` set to `cascade`, `set null` or `set default` contributes its `tableTo`.

     On 2026-12-03 both sources gave the same nine tables (the 0002 snapshot held 24 such keys); with 0003 they give ten, `design` included.
   - **Why there is no override:**
     - D1 docs: "D1 enforces that foreign key constraints are valid within all queries and migrations", "user queries cannot change this during a query or migration", "Deferring checks does not disable ON DELETE CASCADE" and "Dropping a parent table can still delete child rows" ([D1 foreign keys](https://developers.cloudflare.com/d1/sql-api/foreign-keys/), verified).
     - SQLite docs: `DROP TABLE` "performs an implicit DELETE to remove all rows from the table before dropping it", which "may invoke foreign key actions" ([SQLite foreign keys §5](https://www.sqlite.org/foreignkeys.html), verified).
     - So a Drizzle SQLite rebuild (`CREATE TABLE __new_x …; INSERT …; DROP TABLE x; ALTER TABLE __new_x RENAME TO x;`) of a parent table deletes cascade children, for example every item of every user when `user` is rebuilt. It also sets `SET NULL` children to null, for example every item's category, location or bead link.
     - Renaming a parent rewrites the foreign keys that point at it. That is `unverified` for D1 and blocked anyway.
     - Editing `d1_migrations` would make wrangler skip or re-run migrations.
3. **Hand-run migrations are committed as a no-op.** A rebuild of a parent table never goes through auto-deploy:
   1. Ask `planner` for a plan.
   2. Keep the real SQL outside `migrations/`, in `docs/deploy/manual-migrations/NNNN_<name>.sql`.
   3. Test it on a copy of the data, checking child row counts before and after, as the D1 page advises.
   4. Run it with the user's yes (`pnpm --dir studio exec wrangler d1 execute cimelia-inventory --remote --file ...`). A rebuild is one multi-statement file, so `--file` stays here, unlike the one-statement `--remote --json --command` form of `docs/plans/oauth-revoke-tokens.md` §3.10. `--file` goes through D1's import API: with no terminal attached (or with `--json`) it starts at once with no confirmation prompt, it blocks other queries while it runs, and it prints only totals, no rows. So check child row counts before and after with separate read queries, each with `--remote --json --command`. **Warning:** while `--file` runs, the database cannot serve other queries, so the app's requests fail or stall for that time (`unverified`). Pick a quiet time to run it.
   5. Commit the Drizzle-generated `migrations/NNNN_<name>.sql` with its body replaced by a comment that points to the manual file, **and the statement `SELECT 1;`**. A comment alone is not enough: the guard fails on an empty or comment-only file. Auto-deploy then records the file in `d1_migrations` as a harmless no-op, and the CI guard passes on it for good.

   A `SELECT 1`-only migration applies. Verified by the loop 3 local probe: `wrangler d1 migrations apply --local` and vitest `applyD1Migrations` both applied the no-op file.

   Caveat: the workerd tests apply `migrations/`, so the test database will not have the rebuild. The plan must also apply the manual SQL in the test setup, or the tests must not depend on it.
4. **Expand, then contract.** Old code must keep working on the new schema. That keeps a code rollback safe and covers "migrated, then the deploy failed".

## 4. What the user must do by hand (all required before merging the auto-deploy PR)

### 4a. Cloudflare API token
Click path ([Workers GitHub Actions guide](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/), verified up to the template; the custom-token step is `unverified`):
1. Cloudflare dashboard → the account → **Account API tokens** → **Create Token**.
2. Choose **Create Custom Token**, named `github-deploy-studio`.

| Scope | Permission | Status |
|---|---|---|
| Account | Workers Scripts: Edit | Needed: deploy, `secret list`, `deployments status`, rollback. Verified, "Grants write access to Cloudflare Workers scripts" ([permissions](https://developers.cloudflare.com/fundamentals/api/reference/permissions/)) |
| Account | D1: Edit | Needed: `d1 migrations list/apply --remote`. Verified, "Grants write access to D1" ([permissions](https://developers.cloudflare.com/fundamentals/api/reference/permissions/)); Workers roles do not cover D1 ([Workers authorization](https://developers.cloudflare.com/workers/authorization/workers/)) |
| Zone, `cimelia.pl` only | Workers Routes: Edit | **Needed on every deploy.** Wrangler 4.170.0 sends `PUT .../domains/records` on every deploy that has a custom domain, without checking whether anything changed (`publishCustomDomains` in `wrangler-dist/cli.js`, read 2026-12-03). The docs say a deploy that leaves the connection unchanged needs only Editor access, and that "API tokens need Zone > Workers Routes > Write, scoped to each affected zone" when it changes ([Workers authorization](https://developers.cloudflare.com/workers/authorization/workers/)). Because wrangler always sends the PUT, grant it permanently |

Not granted:
- **Zone: Read.** Not needed (review decision). That wrangler never needs it is `unverified`. If a run fails with a zone lookup error, it fails at `Deploy`; migrations would already be applied, which expand-then-contract makes safe.
- **Workers R2 Storage.** Not needed: the deploy only declares the `IMAGES` binding and makes no R2 calls. `unverified`.
- **DNS: Edit.** Not needed: "Cloudflare creates the DNS record" for a Custom Domain ([custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)). `unverified` whether the token's own scopes are checked for that record.
- **Account Settings / User Details / Memberships: Read.** Not needed while `CLOUDFLARE_ACCOUNT_ID` is set. `unverified`; community reports show `/memberships` errors when the account id is unknown ([example](https://community.cloudflare.com/t/github-actions-workflow-authentication-error/837515)).

Token settings:
- Account resources: **Include → the Cimelia account only.**
- Zone resources: **Include → Specific zone → cimelia.pl.**
- Client IP filtering: none, because GitHub-hosted runner IPs change.
- TTL: set an end date (for example 12 months) and a reminder to renew.
- Then **Create Token**. Copy the token once; it is not shown again.

Account ID: dashboard → **Workers & Pages** → Account ID in the sidebar (`unverified` click path; see [find account and zone IDs](https://developers.cloudflare.com/fundamentals/account/find-account-and-zone-ids/)).

### 4b. GitHub environment and secrets
1. github.com/design4pro/studio.cimelia.pl → **Settings → Environments → New environment**, named `production`.
2. No required reviewers (user decision).
3. **Environment secrets → Add environment secret**: add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
4. **Required:** **Deployment branches and tags → Selected branches and tags → Add deployment branch or tag rule** → `main`. Only `main`; no other branch, no tags.

**What the branch rule does and does not do.**
- **What it does not do:** block or gate the real deploy. A `workflow_run` job runs on the default branch's ref (`GITHUB_REF` is the default branch, per [GitHub: workflow_run](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_run), verified), so it always passes the `main` rule, whatever commit is checked out. Protection of what gets deployed comes from the job's `if:` checks plus 4c–4e.
- **What it does:** stop a *different* workflow from reaching the token. The bot has Write, so it can push a branch that carries its own workflow file, for example one with `on: push` and `environment: production`. That run's ref is the bot's branch, which the rule rejects, so the job never gets the environment's secrets. Without the rule, any branch the bot pushes could read `CLOUDFLARE_API_TOKEN`.
- This holds only while the secrets are **environment** secrets, not repository secrets ([GitHub: deployment environments](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments): environment secrets are available only to jobs that the environment's protection rules allow; `unverified`, page not fetched).

### 4c. Ruleset on `main` (required)
The org is on GitHub Team, so rulesets work on this private repo (checked 2026-12-03; `main` is unprotected today).

**Settings → Rules → Rulesets → New branch ruleset**:
- Target `main`, enforcement **Active**.
- **Bypass list empty**: no admin, no app, no bot.
- Turn on:
  - **Restrict deletions**;
  - **Block force pushes**;
  - **Require a pull request before merging**, with:
    - **Required approvals: 1**;
    - **Require review from Code Owners**;
    - **Dismiss stale pull request approvals when new commits are pushed**;
    - **Require approval of the most recent reviewable push**;
  - **Require status checks to pass**, adding `check` from CI, with **Require branches to be up to date before merging**.

With these settings, a bot push after your approval voids the approval.

You cannot approve your own PR (N4). So every change to a code-owned path (`.github/`, `migrations/`, `wrangler.jsonc`, `vite.config.ts`, `package.json`, `pnpm-lock.yaml`) must come as a PR from the bot, or from another person, and be approved by you. That includes your own edits: commit them through the bot's branch and PR, or the ruleset will not let them merge. This is intended.

### 4d. CODEOWNERS (required)
Add the file `.github/CODEOWNERS` in the auto-deploy PR. The user is the only code owner; the bot is never one.
```
/.github/          @<the user's GitHub login>
/migrations/       @<the user's GitHub login>
/wrangler.jsonc    @<the user's GitHub login>
/vite.config.ts    @<the user's GitHub login>
/package.json      @<the user's GitHub login>
/pnpm-lock.yaml    @<the user's GitHub login>
```
`/.github/` covers the workflows, the scripts and CODEOWNERS itself.

### 4e. Bot account for agents (required; user decision "Separate bot account (Recommended)")
Agents push and open PRs as the bot. You approve as code owner, then merge. GitHub does not let a PR's author approve their own PR, so the bot is what makes "Require review from Code Owners" workable (`unverified`: GitHub docs not fetched).

1. **Create the account** (you, in a private window): sign up a new GitHub account, for example `cimelia-bot`, with its own mailbox. Turn on 2FA. GitHub's terms allow one free machine account per person (`unverified`, terms not fetched).
2. **Give it Write access to this repo only.** As an org owner: github.com/design4pro/studio.cimelia.pl → **Settings → Collaborators and teams → Add people** → `cimelia-bot` → role **Write**. Not Maintain, not Admin. Accept the invitation from the bot account.
3. **Allow fine-grained tokens in the org, if needed.** Org **Settings → Personal access tokens → Settings**: allow fine-grained tokens, with approval required.
4. **Create the bot's token.** As `cimelia-bot`: **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**:
   - Resource owner: `design4pro`.
   - Repository access: **Only select repositories → studio.cimelia.pl**.
   - Repository permissions:
     - **Contents: Read and write**;
     - **Pull requests: Read and write**;
     - **Workflows: Read and write** (needed to push changes under `.github/workflows/`);
     - **Actions: Read** (for `gh run list` / `gh run view`);
     - **Metadata: Read** (automatic).
   - Expiry: 90 days.
   - Then approve the token request as org owner (org **Settings → Personal access tokens → Pending requests**).
5. **Install it for agents** (you run these in your own terminal; agents never see the token):
   ```sh
   # gh: a separate config dir, so your own gh login is untouched
   GH_CONFIG_DIR="$HOME/.config/gh-cimelia-bot" gh auth login --hostname github.com --git-protocol https --with-token   # paste the token, then Ctrl-D
   # git in studio/: push as the bot through gh's credential helper
   git -C studio config --local credential.https://github.com.helper ''
   git -C studio config --local --add credential.https://github.com.helper '!GH_CONFIG_DIR=$HOME/.config/gh-cimelia-bot gh auth git-credential'
   git -C studio config --local user.name  'cimelia-bot'
   git -C studio config --local user.email '<bot id>+cimelia-bot@users.noreply.github.com'
   ```
6. **How agents use it:**
   - Every `gh` call that writes (`gh pr create`, `gh pr comment`) runs with `GH_CONFIG_DIR=$HOME/.config/gh-cimelia-bot`. Setting it in the project `.claude/settings.json` `env` is a team-rule item (section 8).
   - `git push` from `studio/` uses the bot through the local credential helper.
   - Agents never run `gh pr merge` and never approve.
   - The credential-helper form and the `GH_CONFIG_DIR` behaviour are `unverified` here; `deployer` checks with `gh auth status` and a push to a scratch branch, after your yes.

## 5. Rollback
- **Code:** `pnpm --dir studio exec wrangler rollback <version-id> --message "<reason>"` (local `wrangler rollback --help`, 4.170.0; per the [Wrangler commands](https://developers.cloudflare.com/workers/wrangler/commands/workers/) docs, `--message` skips the prompts).
  - The previous version id is in the run summary.
  - Rollback is limited to the 100 most recent versions ([rollbacks](https://developers.cloudflare.com/workers/configuration/versions-and-deployments/rollbacks/), verified).
  - Rollback needs the user's yes.
- **Data:** "Resources connected to your Worker will not be changed during a rollback" (same page).
  - **D1 migrations are forward-only.** To undo a schema change, write a new forward migration.
  - For lost data, D1 Time Travel restores the whole database to a point in time. That loses later writes and needs a yes.

## 6. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Destructive migration applied automatically | Allowlist guard that fails closed (section 3, rule 1). It also fails on a missing file or unrecognised list output, runs under `pipefail`, and strips comments before matching. CI runs the same guard on the PR. |
| Cascade delete or SET NULL wipe through a table rebuild, a parent rename or a `d1_migrations` edit | Hard block with no ack (section 3, rule 2). Rebuilds are run by hand with the user's yes and committed as a no-op (rule 3). |
| Migration files wrangler would apply but the guard never sees | The config check requires `migrations_dir: "migrations"`, with no `migrations_pattern` and no `migrations_table`. The guard fails on any file that is not `NNNN_name.sql` at the top level or Drizzle metadata. The deploy fails if the pending table has more rows than well-formed names. |
| Wrong `routes` host takes over the Shopify apex or `www` DNS | The route allowlist runs in CI on the PR, in the deploy job before any remote step, and again on the built `build/server/wrangler.json` right before `Deploy` (2b). |
| Deploy racing a second merge | One concurrency group, `cancel-in-progress: false`, `queue: max`, plus the stale-commit skip. |
| Token leak | The token reaches only the five wrangler steps. Never in install or build (guarded), never in PR or fork code, never with a PR-writable cache. Plus minimal scopes, one zone, an expiry date, pinned actions and `persist-credentials: false`. If it leaks: Cloudflare → Account API tokens → **Roll** or **Delete** it, then update the secret. |
| Malicious or mistaken change to the workflow, scripts, migrations, config or dependencies | Agents work as a Write-role bot. The ruleset has an empty bypass list, a required Code Owners approval that is dismissed on any new push, and CODEOWNERS on `.github/`, `migrations/`, `wrangler.jsonc`, `vite.config.ts`, `package.json` and `pnpm-lock.yaml` (4c–4e). |
| `secrets.required` fails a deploy | "If any required secrets are missing, the command fails" ([configuration](https://developers.cloudflare.com/workers/wrangler/configuration/), verified). The workflow compares the names before migrating, so nothing changes. A PR that adds a secret name needs `wrangler secret put` (with a yes) before it is merged. |
| Node 20 actions | Node 20 has been removed from GitHub runners ([changelog 2026-09-24](https://github.blog/changelog/2026-09-24-node-20-is-no-longer-available-in-github-actions/); `unverified`, from search results). `deploy.yml` is on node24; bump `ci.yml` with the diff in 2d. |
| Migrated, then the deploy fails | Expand, then contract. Re-running the job only deploys. |
| Smoke check fails | The job fails and the summary shows the rollback command. No automatic rollback (team rule). |
| `workflow_run` stops silently | It needs `deploy.yml` on `main` and CI's `name: CI` unchanged. |

## 6a. Accepted residual risks
Recorded on purpose. The user accepts these with the merge of the auto-deploy PR.
- **Install scripts can change what runs with the token.** `pnpm install` runs dependency lifecycle scripts (for example `postinstall: wrangler types`, plus any in transitive packages) without the token. They can still rewrite files in `node_modules/`, including wrangler itself, which later runs with the token. Mitigations: the frozen lockfile, `pnpm-lock.yaml` and `package.json` under CODEOWNERS, and no PR-writable cache. A compromised published package would still get through.
- **Workers Scripts: Edit and D1: Edit are account-wide.** Cloudflare's token permissions for Workers scripts and D1 have no per-Worker or per-database scope ([permissions](https://developers.cloudflare.com/fundamentals/api/reference/permissions/) lists them as Account scope). A leaked token could change or delete any Worker or D1 database in the Cimelia account, not only `cimelia-inventory`. Mitigations: the token never reaches install or build, the expiry date, and keeping unrelated production resources out of this account.
- **The bot's Write role can merge an approved PR.** GitHub rulesets cannot limit who presses Merge once approvals and checks pass (`unverified`). Mitigations: approvals are dismissed on any new push, and the team rule bars agents from `gh pr merge`.
- **N2: your own `gh` login stays on this machine** (user decision: "Accept the risk").
  - Your account is the only code owner, and its `gh` credentials remain in your default `gh` config and keyring. An agent on this machine can bypass the bot by using them, for example:
    - `gh api` with your login, without `GH_CONFIG_DIR`;
    - overriding `GH_CONFIG_DIR` or `GH_TOKEN`.
  - Such an agent could approve, or approve and merge, a PR as you, and that PR deploys to production.
  - So the Code Owners gate holds against the bot **only while agents use the bot login**. That is enforced by convention (team rules and the `GH_CONFIG_DIR` setting), not technically.
- **The smoke check is shallow.** A logic bug that still returns the expected status codes deploys. The deployer's manual read-only checks in phase `record` remain the backstop.

## 7. The A2 rename (studio.cimelia.pl) under auto-deploy
The full design is in `docs/plans/studio-domain-switch.md` (§3.5 Deploy A, §3.6 Deploy B, §3.11 rollback). Each deploy is one PR. Merge them in order, and merge B only after A's Deploy run has finished and rows DA1–DA12 pass: otherwise the stale-commit skip would deploy them as one release. Same day is fine.

The host logic is code in Deploy A (`app/server/hosts.ts`, read from three `vars`). Deploy B changes only config and text.

**Deploy A (PR A):**
- Code: the host config module, the redirect as the first step in `workers/app.ts`, Better Auth `trustedOrigins`, the MCP base and the Settings MCP URL from the main host.
- `wrangler.jsonc`:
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
  "workers_dev": true
  ```
  The studio route is already in the allowlist.
- Keep `SITE`, the environment `url` and the issuer on inventory.
- This needs Workers Routes: Edit on `cimelia.pl`.
- Before merging, confirm that no DNS record exists for `studio`, because in CI wrangler would override it.
- After the merge, check that `https://studio.cimelia.pl` serves with a valid certificate.

**Deploy B (PR B)**, all in the same PR:
- `wrangler.jsonc` `vars` only (routes and `workers_dev: true` stay as in A; inventory must stay attached so it can answer with the redirect):
  ```diff
  -    "BETTER_AUTH_URL": "https://inventory.cimelia.pl",
  -    "AUTH_EXTRA_ORIGINS": "https://studio.cimelia.pl",
  -    "REDIRECT_HOSTS": ""
  +    "BETTER_AUTH_URL": "https://studio.cimelia.pl",
  +    "AUTH_EXTRA_ORIGINS": "",
  +    "REDIRECT_HOSTS": "inventory.cimelia.pl,cimelia-inventory.design4pro.workers.dev"
  ```
  From this, the OAuth issuer becomes `https://studio.cimelia.pl/api/auth` and the MCP resource `https://studio.cimelia.pl/mcp`. inventory and the `workers.dev` host answer every request with a 308 to the same path on studio.
- Text: the import User-Agent (`app/server/import/index.ts`, `+https://studio.cimelia.pl`) and its test, `README.md`, `studio/CLAUDE.md`.
- `deploy.yml`: `SITE: https://studio.cimelia.pl`, and the environment `url: https://studio.cimelia.pl`. The smoke check then expects `.issuer == "https://studio.cimelia.pl/api/auth"` and checks `/mcp` and the protected-resource URL on studio.
- No domain is added, but wrangler still sends its domains PUT, so the token's Workers Routes: Edit is used as on every deploy. Users sign in again on studio, and MCP clients are removed and added again with the studio URL.
- Because PR B changes `.github/workflows/`, it needs the Code Owners review (4d).
- Rollback of B: `wrangler rollback <Deploy A version id>` brings back the A vars (both hosts serve, issuer inventory, no redirect).

## 8. Team-rule changes needed (a list; the wording is applied by hand)
- **Root `CLAUDE.md`, production-actions rule:**
  - Merging to `studio` `main` is a production action (deploy plus remote migrations).
  - No merge or push to `main` without a yes.
  - Hand-run `deploy` or `db:migrate:remote` is only for the manual cases: cascade-parent rebuilds and Deploy A if needed.
  - The line "There is no automatic deploy" must change.
- **`.claude/agents/deployer.md`:**
  - Repo name → `design4pro/studio.cimelia.pl`.
  - The CI section describes `deploy.yml` and the two scripts.
  - Phase `preflight` runs on the PR before the merge: pending migrations, the guard result, the cascade check, secrets, the route allowlist, the config diff.
  - Phase `record` (named `execute` until 2026-12-04) = watch the Deploy run, then the full manual smoke check, reads only.
  - Rollback still needs a yes.
- **`.claude/agents/chief.md`:**
  - Deploy pipeline: preflight on the PR → the user's yes to merge → watch the Deploy run → smoke check.
  - The production-actions rule names merging to `main`.
  - Cascade-parent rebuilds go through the planner and a manual migration with a yes.
- **`.claude/agents/tester.md` / plan:** the guard fixtures in 2e. The `SELECT 1`-only migration probe is done: per the chief, it was verified locally with wrangler `--local` and vitest `applyD1Migrations`.
- **Bot account:** every agent that writes to GitHub (`implementer` commits, the chief or `deployer` opening PRs) works as `cimelia-bot`. Set `GH_CONFIG_DIR=$HOME/.config/gh-cimelia-bot` in the project settings `env`, use the git config from 4e, never approve, never merge.
- **Hand-run migrations:** rule 3 (manual SQL in `docs/deploy/manual-migrations/`, a `SELECT 1` no-op in `migrations/`) goes into `CLAUDE.md`'s schema-change rule.

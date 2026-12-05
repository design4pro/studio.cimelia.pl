# Proposal 2026-12-05: `CLAUDE.md` with `<important if>` blocks

Source: the user ran `/improve-claude-md` (chief brief, phase propose). No retro behind it; the evidence is structural: `CLAUDE.md` is loaded by every agent, and its 11 "Working rules" sit in one flat list, so a rule that matters to one task (schema, UI strings, deploys) competes for attention with every other one. Related lesson rows: L1, L2, L3, L4, L5, L9 (`docs/agents/lessons.md`), all of which name `CLAUDE.md` as a place the rule lives; every one of those rules is kept below.

Expected effect: the foundational map and the safety rules stay bare and read on every task; each task-specific rule fires under its own narrow condition, so an agent changing the schema sees the schema rule as addressed to it, and an agent writing copy is not asked to weigh the deploy flow.

**Needs the user directly.** This whole proposal is one item (C1) and changes only `CLAUDE.md`, so Claude Code will not let a relayed approval apply it. The user pastes section 1 in, or tells the improver to apply it in a session where the improver is the main agent.

## 1. Proposed `CLAUDE.md` (full text, item C1)

````markdown
# Cimelia Studio

Cimelia is a jewelry-making brand. This repo (`design4pro/studio.cimelia.pl`, private) holds its app, **Cimelia Studio**, and the agent team that builds it. On disk it is the `studio/` folder of the brand folder `cimelia.pl/`, which also keeps `dns-cimelia-pl.md` and the git worktrees in `.worktrees/`.

Sessions opened here start as `chief` (`.claude/settings.json`). Team map, pipelines and lessons: `docs/agents/README.md`. Plans: `docs/plans/`. Retros: `docs/retro/`. Deploy records: `docs/deploy/`. Features, MCP setup and deploy steps: `README.md`.

## App

- **Domain:** the live app is at https://studio.cimelia.pl. `inventory.cimelia.pl` and the `workers.dev` host answer with a 308 to studio (`REDIRECT_HOSTS`, `app/server/hosts.ts`). The Worker, D1 database and R2 bucket keep their `cimelia-inventory` names (see `wrangler.jsonc`).
- **Stack:** React Router 8 (framework mode, SSR) on Cloudflare Workers, Vite 8 + `@cloudflare/vite-plugin`, D1 + Drizzle, R2 (`IMAGES`), Better Auth (email/password, JWT, OAuth provider, MCP plugin), `@modelcontextprotocol/server`, shadcn/ui (Radix + Base UI, lucide) on Tailwind v4 (tokens are in `app/app.css`, there is no tailwind config), i18next en/pl, zod 4.
- **Entry:** `workers/app.ts` runs, in order: the 308 for old hosts, the 403 for a write from another origin (`app/server/origin-check.ts`), the CORS preflight for `/mcp` and `/.well-known`, the body-size check (`app/server/body-limit.ts`), then `/mcp`, `/.well-known`, `/api/auth` and React Router.
- **Service layer:** `app/server/inventory/*`, shared by the UI routes and the MCP tools (`app/server/mcp/`).
- **Import:** `app/server/import/` fetches shop pages (royal-stone.pl) and parses JSON-LD, OpenGraph and the attribute table. Fixtures are in `test/fixtures/`.
- **Tests:** Vitest runs inside workerd (`@cloudflare/vitest-plugin`) with D1 migrations applied (`test/apply-migrations.ts`).
- **Skills:** `react-router` and `shadcn` are in `.agents/skills/`, linked from `.claude/skills/`.

## Commands

pnpm only (never npm or yarn). Run scripts from the repo root: `pnpm <script>`. Done = `pnpm typecheck` and `pnpm test` both pass.

```
pnpm typecheck
pnpm test                  # Vitest in workerd
pnpm dev                   # http://localhost:5173; needs .dev.vars and pnpm db:migrate:local
pnpm db:migrate:local
pnpm db:generate           # after editing app/server/db/schema.ts
pnpm run deploy            # production: the user's yes first
pnpm db:migrate:remote     # production: the user's yes first
wrangler secret ...        # production: the user's yes first
```

## Rules for every task

- **One session changes this checkout at a time.** If a `pnpm` script fails with a store or `node_modules` path you did not expect, stop and report it. Do not reinstall.
- Secrets (`.dev.vars`, `.env*`) are off limits: never read, copy, list, test for or print them. To copy the app somewhere, use `rsync --exclude '.dev.vars*' --exclude '.env*'`. `.claude/hooks/guard-secrets.py` (Bash) and `.claude/hooks/guard-secret-paths.py` (file tools) enforce this.
- **A denial means stop.** If a tool call or command is denied or blocked by a hook, do not look for another way to reach the same target. Stop and report what was denied and why you needed it.
- **The user's constraints in a brief override your own checklist.** If a brief says, for example, "no remote commands", skip any checklist step that would break it, and report that step as not run.

<important if="you are reading a retro, deploy record, proposal or finished plan written before 2026-12-04">
Those files use the old layout, where the team lived in the brand folder: there `studio/X` means `X` here, `pnpm --dir studio <script>` means `pnpm <script>`, and `git -C studio` means `git`.
</important>

<important if="you are adding or changing business logic used by a UI route or an MCP tool">
Put it in the service layer (`app/server/inventory/*`), not in routes or tools.
</important>

<important if="you are writing or changing a DB query on user data, including in an MCP tool">
Every DB query on user data is scoped by `userId`. No exceptions, including MCP tools.
</important>

<important if="you are adding or changing UI strings">
Every UI string goes into both `app/locales/en` and `app/locales/pl` (the `locales.test.ts` test checks key parity). Polish copy must read as native Polish.
</important>

<important if="you are changing the DB schema or migrations">
Edit `app/server/db/schema.ts`, then run `pnpm db:generate`. Never hand-edit applied migrations.
</important>

<important if="you are about to run an install, build or probe that needs its own node_modules">
Run it in a scratch folder outside this project (`../../cimelia-scratch/<slug>/` from this checkout, with its own `--store-dir`), never inside the repo.
</important>

<important if="a spec, plan, brief, test or code you write depends on how workerd, the URL parser or a library behaves">
**Probe runtime behaviour before you rely on it.** This covers URL normalisation, request framing such as Content-Length, header handling and error types. Cite a probe: a test run in workerd, or the docs, quoted. Until then, mark the claim `unverified`. The chief gets each `unverified` claim probed (usually by `tester`) before code that depends on it is written.
</important>

<important if="you are about to run a production action: pnpm run deploy, pnpm db:migrate:remote, wrangler secret, git push, or anything in Cloudflare that changes state">
It needs the user's explicit yes in chat, every time.
</important>

<important if="you are working on CI, branches, pull requests, merges or deploys">
`.github/workflows/ci.yml` runs typecheck, tests and the team checks on every PR, and as the `check` job of `.github/workflows/deploy.yml`, so a red check also blocks deploys. Deploys are automatic: a merge into `develop` deploys staging (https://preview-studio.cimelia.pl) and opens or updates the `develop` → `main` release PR; a merge into `main` deploys production (https://studio.cimelia.pl) at once, and only a tree that staging deployed. Only the user merges into `main`; that merge is the production yes.
</important>
````

## 2. Unified diff against the current `CLAUDE.md`

Written by hand (a Bash `diff -u` run was blocked by the secrets hook; see the return). Line counts in the hunk header were checked against both texts.

````diff
--- a/CLAUDE.md
+++ b/CLAUDE.md
@@ -1,33 +1,73 @@
 # Cimelia Studio
 
-Cimelia is a jewelry-making brand. This repo (`design4pro/studio.cimelia.pl`, private) holds its app, **Cimelia Studio** (live at https://studio.cimelia.pl), and the agent team that builds it. On disk it is the `studio/` folder of the brand folder `cimelia.pl/`, which also keeps `dns-cimelia-pl.md` and the git worktrees in `.worktrees/`.
+Cimelia is a jewelry-making brand. This repo (`design4pro/studio.cimelia.pl`, private) holds its app, **Cimelia Studio**, and the agent team that builds it. On disk it is the `studio/` folder of the brand folder `cimelia.pl/`, which also keeps `dns-cimelia-pl.md` and the git worktrees in `.worktrees/`.
 
 Sessions opened here start as `chief` (`.claude/settings.json`). Team map, pipelines and lessons: `docs/agents/README.md`. Plans: `docs/plans/`. Retros: `docs/retro/`. Deploy records: `docs/deploy/`. Features, MCP setup and deploy steps: `README.md`.
 
-Files written before 2026-12-04 (retros, deploy records, proposals, finished plans) use the old layout, where the team lived in the brand folder: there `studio/X` means `X` here, `pnpm --dir studio <script>` means `pnpm <script>`, and `git -C studio` means `git`.
-
 ## App
 
-- **Domain:** the live app is at `studio.cimelia.pl`. `inventory.cimelia.pl` and the `workers.dev` host answer with a 308 to studio (`REDIRECT_HOSTS`, `app/server/hosts.ts`). The Worker, D1 database and R2 bucket keep their `cimelia-inventory` names (see `wrangler.jsonc`).
+- **Domain:** the live app is at https://studio.cimelia.pl. `inventory.cimelia.pl` and the `workers.dev` host answer with a 308 to studio (`REDIRECT_HOSTS`, `app/server/hosts.ts`). The Worker, D1 database and R2 bucket keep their `cimelia-inventory` names (see `wrangler.jsonc`).
 - **Stack:** React Router 8 (framework mode, SSR) on Cloudflare Workers, Vite 8 + `@cloudflare/vite-plugin`, D1 + Drizzle, R2 (`IMAGES`), Better Auth (email/password, JWT, OAuth provider, MCP plugin), `@modelcontextprotocol/server`, shadcn/ui (Radix + Base UI, lucide) on Tailwind v4 (tokens are in `app/app.css`, there is no tailwind config), i18next en/pl, zod 4.
-- **Entry:** `workers/app.ts` runs, in order: the 308 for old hosts (`REDIRECT_HOSTS`, `app/server/hosts.ts`), the 403 for a write from another origin (`app/server/origin-check.ts`), the CORS preflight for `/mcp` and `/.well-known`, the body-size check (`app/server/body-limit.ts`), then `/mcp`, `/.well-known`, `/api/auth` and React Router.
-- **Service layer:** `app/server/inventory/*`. It is shared by the UI routes and the MCP tools (`app/server/mcp/`). Put business logic here, not in routes or tools.
+- **Entry:** `workers/app.ts` runs, in order: the 308 for old hosts, the 403 for a write from another origin (`app/server/origin-check.ts`), the CORS preflight for `/mcp` and `/.well-known`, the body-size check (`app/server/body-limit.ts`), then `/mcp`, `/.well-known`, `/api/auth` and React Router.
+- **Service layer:** `app/server/inventory/*`, shared by the UI routes and the MCP tools (`app/server/mcp/`).
 - **Import:** `app/server/import/` fetches shop pages (royal-stone.pl) and parses JSON-LD, OpenGraph and the attribute table. Fixtures are in `test/fixtures/`.
-- **Tests:** Vitest runs inside workerd (`@cloudflare/vitest-plugin`) with D1 migrations applied (`test/apply-migrations.ts`). Run them with `pnpm test`.
-- **Dev:** `pnpm dev` on http://localhost:5173. Needs `.dev.vars` and `pnpm db:migrate:local`.
-- **Skills:** `react-router` and `shadcn` are in `.agents/skills/`, linked from `.claude/skills/`. The shadcn MCP server is available.
+- **Tests:** Vitest runs inside workerd (`@cloudflare/vitest-plugin`) with D1 migrations applied (`test/apply-migrations.ts`).
+- **Skills:** `react-router` and `shadcn` are in `.agents/skills/`, linked from `.claude/skills/`.
 
-## Working rules (all agents)
-
-- pnpm only. Never npm/yarn. Run scripts from the repo root: `pnpm <script>`.
-- **One session changes this checkout at a time.** Installs, builds and probes that need their own `node_modules` run in a scratch folder outside this project (`../../cimelia-scratch/<slug>/` from this checkout, with its own `--store-dir`), never inside the repo. If a `pnpm` script fails with a store or `node_modules` path you did not expect, stop and report it. Do not reinstall.
-- Done = `pnpm typecheck` and `pnpm test` both pass.
-- Every DB query on user data is scoped by `userId`. No exceptions, including MCP tools.
-- Every UI string goes into both `app/locales/en` and `app/locales/pl` (the `locales.test.ts` test checks key parity). Polish copy must read as native Polish.
-- Schema changes: edit `app/server/db/schema.ts`, then `pnpm db:generate`. Never hand-edit applied migrations.
-- **Probe runtime behaviour before you rely on it.** A spec, plan, brief or test that depends on how workerd, the URL parser or a library behaves (URL normalisation, request framing such as Content-Length, header handling, error types) cites a probe: a test run in workerd, or the docs, quoted. Until then, mark the claim `unverified`. The chief gets each `unverified` claim probed (usually by `tester`) before code that depends on it is written.
-- Production actions (`pnpm run deploy`, `pnpm db:migrate:remote`, `wrangler secret`, `git push`, anything in Cloudflare that changes state) need the user's explicit yes in chat, every time.
-- Secrets (`.dev.vars`, `.env*`) are off limits: never read, copy, list, test for or print them. To copy the app somewhere, use `rsync --exclude '.dev.vars*' --exclude '.env*'`. `.claude/hooks/guard-secrets.py` enforces this for every Bash command.
-- **A denial means stop.** If a tool call or command is denied or blocked by a hook, do not look for another way to reach the same target. Stop and report what was denied and why you needed it.
-- **The user's constraints in a brief override your own checklist.** If a brief says, for example, "no remote commands", skip any checklist step that would break it, and report that step as not run.
-- CI and deploys: `.github/workflows/ci.yml` runs typecheck, tests and the team checks on every PR, and as the `check` job of `.github/workflows/deploy.yml`, so a red check also blocks deploys. Deploys are automatic: a merge into `develop` deploys staging (https://preview-studio.cimelia.pl) and opens or updates the `develop` → `main` release PR; a merge into `main` deploys production (https://studio.cimelia.pl) at once, and only a tree that staging deployed. Only the user merges into `main`; that merge is the production yes.
+## Commands
+
+pnpm only (never npm or yarn). Run scripts from the repo root: `pnpm <script>`. Done = `pnpm typecheck` and `pnpm test` both pass.
+
+```
+pnpm typecheck
+pnpm test                  # Vitest in workerd
+pnpm dev                   # http://localhost:5173; needs .dev.vars and pnpm db:migrate:local
+pnpm db:migrate:local
+pnpm db:generate           # after editing app/server/db/schema.ts
+pnpm run deploy            # production: the user's yes first
+pnpm db:migrate:remote     # production: the user's yes first
+wrangler secret ...        # production: the user's yes first
+```
+
+## Rules for every task
+
+- **One session changes this checkout at a time.** If a `pnpm` script fails with a store or `node_modules` path you did not expect, stop and report it. Do not reinstall.
+- Secrets (`.dev.vars`, `.env*`) are off limits: never read, copy, list, test for or print them. To copy the app somewhere, use `rsync --exclude '.dev.vars*' --exclude '.env*'`. `.claude/hooks/guard-secrets.py` (Bash) and `.claude/hooks/guard-secret-paths.py` (file tools) enforce this.
+- **A denial means stop.** If a tool call or command is denied or blocked by a hook, do not look for another way to reach the same target. Stop and report what was denied and why you needed it.
+- **The user's constraints in a brief override your own checklist.** If a brief says, for example, "no remote commands", skip any checklist step that would break it, and report that step as not run.
+
+<important if="you are reading a retro, deploy record, proposal or finished plan written before 2026-12-04">
+Those files use the old layout, where the team lived in the brand folder: there `studio/X` means `X` here, `pnpm --dir studio <script>` means `pnpm <script>`, and `git -C studio` means `git`.
+</important>
+
+<important if="you are adding or changing business logic used by a UI route or an MCP tool">
+Put it in the service layer (`app/server/inventory/*`), not in routes or tools.
+</important>
+
+<important if="you are writing or changing a DB query on user data, including in an MCP tool">
+Every DB query on user data is scoped by `userId`. No exceptions, including MCP tools.
+</important>
+
+<important if="you are adding or changing UI strings">
+Every UI string goes into both `app/locales/en` and `app/locales/pl` (the `locales.test.ts` test checks key parity). Polish copy must read as native Polish.
+</important>
+
+<important if="you are changing the DB schema or migrations">
+Edit `app/server/db/schema.ts`, then run `pnpm db:generate`. Never hand-edit applied migrations.
+</important>
+
+<important if="you are about to run an install, build or probe that needs its own node_modules">
+Run it in a scratch folder outside this project (`../../cimelia-scratch/<slug>/` from this checkout, with its own `--store-dir`), never inside the repo.
+</important>
+
+<important if="a spec, plan, brief, test or code you write depends on how workerd, the URL parser or a library behaves">
+**Probe runtime behaviour before you rely on it.** This covers URL normalisation, request framing such as Content-Length, header handling and error types. Cite a probe: a test run in workerd, or the docs, quoted. Until then, mark the claim `unverified`. The chief gets each `unverified` claim probed (usually by `tester`) before code that depends on it is written.
+</important>
+
+<important if="you are about to run a production action: pnpm run deploy, pnpm db:migrate:remote, wrangler secret, git push, or anything in Cloudflare that changes state">
+It needs the user's explicit yes in chat, every time.
+</important>
+
+<important if="you are working on CI, branches, pull requests, merges or deploys">
+`.github/workflows/ci.yml` runs typecheck, tests and the team checks on every PR, and as the `check` job of `.github/workflows/deploy.yml`, so a red check also blocks deploys. Deploys are automatic: a merge into `develop` deploys staging (https://preview-studio.cimelia.pl) and opens or updates the `develop` → `main` release PR; a merge into `main` deploys production (https://studio.cimelia.pl) at once, and only a tree that staging deployed. Only the user merges into `main`; that merge is the production yes.
+</important>
````

## 3. Every original instruction, and where it goes

Line numbers are the current `CLAUDE.md`.

| # | Line | Original instruction | Outcome | Condition / reason |
|---|---|---|---|---|
| 1 | 1 | Title "Cimelia Studio" | kept bare | identity |
| 2 | 3 | Brand, repo, app, team; `studio/` in `cimelia.pl/`, `dns-cimelia-pl.md`, `.worktrees/` | kept bare | identity and project map |
| 3 | 3 | "(live at https://studio.cimelia.pl)" | **cut (duplicate)** | the Domain bullet carries the same URL; kept there as a link |
| 4 | 5 | Sessions start as `chief`; where team map, plans, retros, deploy records, README live | kept bare | project map |
| 5 | 7 | Files before 2026-12-04 use the old layout, with the three translations | wrapped | "you are reading a retro, deploy record, proposal or finished plan written before 2026-12-04" (principle 5: kept in full) |
| 6 | 11 | Domain: live app, 308 from `inventory` and `workers.dev` (`REDIRECT_HOSTS`, `hosts.ts`), `cimelia-inventory` names in `wrangler.jsonc` | kept bare | project map |
| 7 | 12 | Stack, incl. Tailwind tokens in `app/app.css`, no tailwind config | kept bare | condensed stack; the no-config note is a gotcha no file confesses |
| 8 | 13 | Entry order in `workers/app.ts` | kept bare | project map |
| 9 | 13 | "(`REDIRECT_HOSTS`, `app/server/hosts.ts`)" inside Entry | **cut (duplicate)** | same pointer as the Domain bullet one line up |
| 10 | 14 | Service layer `app/server/inventory/*` shared by UI routes and MCP tools (`app/server/mcp/`) | kept bare | project map |
| 11 | 14 | "Put business logic here, not in routes or tools" | wrapped | "you are adding or changing business logic used by a UI route or an MCP tool" |
| 12 | 15 | Import: `app/server/import/`, royal-stone.pl, JSON-LD/OpenGraph/attribute table, fixtures in `test/fixtures/` | kept bare | project map |
| 13 | 16 | Tests: Vitest in workerd, `@cloudflare/vitest-plugin`, migrations via `test/apply-migrations.ts` | kept bare | project map |
| 14 | 16 | "Run them with `pnpm test`" | moved to Commands | principle 3 |
| 15 | 17 | `pnpm dev` on :5173; needs `.dev.vars` and `pnpm db:migrate:local` | moved to Commands (comment on `pnpm dev`) | principle 3 |
| 16 | 18 | Skills `react-router`, `shadcn` in `.agents/skills/`, linked from `.claude/skills/` | kept bare | map; tells agents the skills are project-pinned |
| 17 | 18 | "The shadcn MCP server is available" | **cut (discoverable)** | the `mcp__shadcn__*` tools are in every agent's tool list that may use them; the sentence changes no behaviour |
| 18 | 20 | Heading "Working rules (all agents)" | replaced | by "Commands", "Rules for every task" and the `<important if>` blocks; no hook or tool reads the heading (section 4) |
| 19 | 22 | pnpm only, never npm/yarn; scripts from the repo root | kept bare (Commands) | needed on almost every task |
| 20 | 23 | One session changes this checkout at a time | kept bare (Rules for every task) | safety rule (principle 4); agents rely on reading it (L5) |
| 21 | 23 | Installs, builds, probes needing own `node_modules` go in `../../cimelia-scratch/<slug>/` with own `--store-dir`, never in the repo | wrapped | "you are about to run an install, build or probe that needs its own node_modules"; path unchanged, so the `(CLAUDE.md)` pointers in `planner.md`, `tester.md`, `checks.md` still land |
| 22 | 23 | Unexpected store or `node_modules` path: stop and report; do not reinstall | kept bare (with rule 20) | safety; any `pnpm` run can hit it, not only scratch installs |
| 23 | 24 | Done = `pnpm typecheck` and `pnpm test` both pass | kept bare (Commands) | applies to every code change |
| 24 | 25 | Every DB query on user data scoped by `userId`, incl. MCP tools | wrapped | "you are writing or changing a DB query on user data, including in an MCP tool" |
| 25 | 26 | UI strings in both `en` and `pl`, `locales.test.ts` checks parity; native Polish | wrapped | "you are adding or changing UI strings" |
| 26 | 27 | Schema: edit `schema.ts`, then `pnpm db:generate`; never hand-edit applied migrations | wrapped | "you are changing the DB schema or migrations"; `pnpm db:generate` also in Commands |
| 27 | 28 | Probe runtime behaviour; cite a probe or the docs; mark `unverified`; chief gets it probed (usually `tester`) before dependent code | wrapped | "a spec, plan, brief, test or code you write depends on how workerd, the URL parser or a library behaves"; text unchanged in meaning (L9; `plan_lint.py` matches `` `unverified` `` in plans, not here) |
| 28 | 29 | Production actions (`pnpm run deploy`, `pnpm db:migrate:remote`, `wrangler secret`, `git push`, Cloudflare state changes) need the user's explicit yes, every time | wrapped | "you are about to run a production action: ..."; the condition names every action, and the three commands also appear in Commands marked "production: the user's yes first", so a reader of the Commands block sees the gate too (L4) |
| 29 | 30 | Secrets off limits; never read, copy, list, test for or print; `rsync` excludes | kept bare | safety (principle 4, L1) |
| 30 | 30 | "`guard-secrets.py` enforces this for every Bash command" | kept, **corrected** | stale: since `ef3885a`, `guard-secret-paths.py` covers the file tools too; the line now names both hooks |
| 31 | 31 | A denial means stop; report what and why | kept bare | safety (principle 4, L2) |
| 32 | 32 | User constraints in a brief override your checklist; report the skipped step | kept bare | safety (principle 4, L3) |
| 33 | 33 | CI and deploy flow: `ci.yml`, `check` job, staging on `develop`, release PR, production on `main`, only the user merges, the merge is the production yes | wrapped | "you are working on CI, branches, pull requests, merges or deploys" |
| 34 | (all) | Commands `pnpm test`, `pnpm typecheck`, `pnpm dev` (:5173), `pnpm db:migrate:local`, `pnpm db:generate`, `pnpm run deploy`, `pnpm db:migrate:remote`, `wrangler secret` | one Commands block | principle 3; all eight present |

Counts: 33 lines before, 73 after (the growth is tags, the commands block and blank lines; the instruction text is about the same length). 9 `<important if>` blocks. 3 cuts (rows 3, 9, 17), 1 stale fact corrected (row 30), nothing else dropped.

Safety rules kept bare although a hook enforces them (principle 4): secrets (hooks `guard-secrets.py`, `guard-secret-paths.py`): agents need the rule to avoid spending a blocked call and to write `rsync` excludes, which no hook writes for them. A denial means stop: no hook can enforce "do not look for another way". One session per checkout and user constraints: no hook covers them.

## 4. Hook and test impact

Searched: `grep -rn CLAUDE.md .claude/hooks docs/agents/tools .claude/agents .github`, and the headings and key phrases ("Working rules", "## App", "One session changes", "A denial means stop", `cimelia-scratch`) in `.claude/hooks`, `docs/agents/tools`, `test`, `.github`.

- `.claude/hooks/restrict-paths.sh` and `docs/agents/tools/test_team_hooks.py` name `CLAUDE.md` only as a write-path prefix for the improver. No change.
- `.claude/hooks/guard-secret-paths.py` prints "(CLAUDE.md)" as the source of the rule. The rule stays in `CLAUDE.md`, bare. No change.
- No hook, tool, test or workflow reads `CLAUDE.md`'s text or headings. `team_map.py` reads `.claude/agents/*.md` and `docs/agents/README.md` only; `lessons_lint.py` only checks that names in `lessons.md` exist (`CLAUDE.md` still does).
- Prose pointers `(CLAUDE.md)` in `chief.md`, `planner.md`, `tester.md`, `implementer.md` and `checks.md` (scratch folder, one session, production yes) still point at text that exists after the change. No change needed.
- `docs/agents/lessons.md` rows L1–L5 and L9 keep `CLAUDE.md` in "Lives in"; nothing to update on apply beyond a lessons-log entry for this restructure.

Not in scope, noted for a later round: L4 says "`CLAUDE.md` (runner part pending U1)" and L7 says "`CLAUDE.md`: C3, open"; this proposal does not add those pending texts.

# Cimelia Studio

Cimelia is a jewelry-making brand. This repo (`design4pro/studio.cimelia.pl`, private) holds its app, **Cimelia Studio**, and the agent team that builds it. On disk it is the `studio/` folder of the brand folder `cimelia.pl/`, which also keeps `dns-cimelia-pl.md` and the git worktrees in `.worktrees/`.

Sessions opened here start as `matt` (`.claude/settings.json`). Team map and skills: `docs/agents/README.md`. Code judgement rules: `CODING_STANDARDS.md`. Matt's dated memory: `docs/wiki/`. Plans: `docs/plans/`. Retros: `docs/retro/`. Deploy records: `docs/deploy/`. Features, MCP setup and deploy steps: `README.md`.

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
**Probe runtime behaviour before you rely on it.** This covers URL normalisation, request framing such as Content-Length, header handling and error types. Cite a probe: a test run in workerd, or the docs, quoted. Until then, mark the claim `unverified`. Matt gets each `unverified` claim probed (usually by `scout`, or `bug-hunter` for a runtime probe in workerd) before code that depends on it is written.
</important>

<important if="you are about to run a production action: pnpm run deploy, pnpm db:migrate:remote, wrangler secret, git push, or anything in Cloudflare that changes state">
It needs the user's explicit yes in chat, every time.
</important>

<important if="you are working on CI, branches, pull requests, merges or deploys">
`.github/workflows/ci.yml` runs typecheck, tests and the team checks on every PR, and as the `check` job of `.github/workflows/deploy.yml`, so a red check also blocks deploys. Deploys are automatic: a merge into `develop` deploys staging (https://preview-studio.cimelia.pl) and opens or updates the `develop` → `main` release PR; a merge into `main` deploys production (https://studio.cimelia.pl) at once, and only a tree that staging deployed. Only the user merges into `main`; that merge is the production yes.
</important>

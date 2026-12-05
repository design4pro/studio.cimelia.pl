# Cimelia Studio

Cimelia is a jewelry-making brand. This repo (`design4pro/studio.cimelia.pl`, private) holds its app, **Cimelia Studio** (live at https://studio.cimelia.pl), and the agent team that builds it. On disk it is the `studio/` folder of the brand folder `cimelia.pl/`, which also keeps `dns-cimelia-pl.md` and the git worktrees in `.worktrees/`.

Sessions opened here start as `chief` (`.claude/settings.json`). Team map, pipelines and lessons: `docs/agents/README.md`. Plans: `docs/plans/`. Retros: `docs/retro/`. Deploy records: `docs/deploy/`. Features, MCP setup and deploy steps: `README.md`.

Files written before 2026-12-04 (retros, deploy records, proposals, finished plans) use the old layout, where the team lived in the brand folder: there `studio/X` means `X` here, `pnpm --dir studio <script>` means `pnpm <script>`, and `git -C studio` means `git`.

## App

- **Domain:** the live app is at `studio.cimelia.pl`. `inventory.cimelia.pl` and the `workers.dev` host answer with a 308 to studio (`REDIRECT_HOSTS`, `app/server/hosts.ts`). The Worker, D1 database and R2 bucket keep their `cimelia-inventory` names (see `wrangler.jsonc`).
- **Stack:** React Router 8 (framework mode, SSR) on Cloudflare Workers, Vite 8 + `@cloudflare/vite-plugin`, D1 + Drizzle, R2 (`IMAGES`), Better Auth (email/password, JWT, OAuth provider, MCP plugin), `@modelcontextprotocol/server`, shadcn/ui (Radix + Base UI, lucide) on Tailwind v4 (tokens are in `app/app.css`, there is no tailwind config), i18next en/pl, zod 4.
- **Entry:** `workers/app.ts` runs, in order: the 308 for old hosts (`REDIRECT_HOSTS`, `app/server/hosts.ts`), the 403 for a write from another origin (`app/server/origin-check.ts`), the CORS preflight for `/mcp` and `/.well-known`, the body-size check (`app/server/body-limit.ts`), then `/mcp`, `/.well-known`, `/api/auth` and React Router.
- **Service layer:** `app/server/inventory/*`. It is shared by the UI routes and the MCP tools (`app/server/mcp/`). Put business logic here, not in routes or tools.
- **Import:** `app/server/import/` fetches shop pages (royal-stone.pl) and parses JSON-LD, OpenGraph and the attribute table. Fixtures are in `test/fixtures/`.
- **Tests:** Vitest runs inside workerd (`@cloudflare/vitest-plugin`) with D1 migrations applied (`test/apply-migrations.ts`). Run them with `pnpm test`.
- **Dev:** `pnpm dev` on http://localhost:5173. Needs `.dev.vars` and `pnpm db:migrate:local`.
- **Skills:** `react-router` and `shadcn` are in `.agents/skills/`, linked from `.claude/skills/`. The shadcn MCP server is available.

## Working rules (all agents)

- pnpm only. Never npm/yarn. Run scripts from the repo root: `pnpm <script>`.
- **One session changes this checkout at a time.** Installs, builds and probes that need their own `node_modules` run in a scratch folder outside this project (`../../cimelia-scratch/<slug>/` from this checkout, with its own `--store-dir`), never inside the repo. If a `pnpm` script fails with a store or `node_modules` path you did not expect, stop and report it. Do not reinstall.
- Done = `pnpm typecheck` and `pnpm test` both pass.
- Every DB query on user data is scoped by `userId`. No exceptions, including MCP tools.
- Every UI string goes into both `app/locales/en` and `app/locales/pl` (the `locales.test.ts` test checks key parity). Polish copy must read as native Polish.
- Schema changes: edit `app/server/db/schema.ts`, then `pnpm db:generate`. Never hand-edit applied migrations.
- **Probe runtime behaviour before you rely on it.** A spec, plan, brief or test that depends on how workerd, the URL parser or a library behaves (URL normalisation, request framing such as Content-Length, header handling, error types) cites a probe: a test run in workerd, or the docs, quoted. Until then, mark the claim `unverified`. The chief gets each `unverified` claim probed (usually by `tester`) before code that depends on it is written.
- Production actions (`pnpm run deploy`, `pnpm db:migrate:remote`, `wrangler secret`, `git push`, anything in Cloudflare that changes state) need the user's explicit yes in chat, every time.
- Secrets (`.dev.vars`, `.env*`) are off limits: never read, copy, list, test for or print them. To copy the app somewhere, use `rsync --exclude '.dev.vars*' --exclude '.env*'`. `.claude/hooks/guard-secrets.py` enforces this for every Bash command.
- **A denial means stop.** If a tool call or command is denied or blocked by a hook, do not look for another way to reach the same target. Stop and report what was denied and why you needed it.
- **The user's constraints in a brief override your own checklist.** If a brief says, for example, "no remote commands", skip any checklist step that would break it, and report that step as not run.
- CI and deploys: `.github/workflows/ci.yml` runs typecheck, tests and the team checks on every PR, and as the `check` job of `.github/workflows/deploy.yml`, so a red check also blocks deploys. Deploys are automatic: a merge into `develop` deploys staging (https://preview-studio.cimelia.pl) and opens or updates the `develop` → `main` release PR; a merge into `main` deploys production (https://studio.cimelia.pl) at once, and only a tree that staging deployed. Only the user merges into `main`; that merge is the production yes.

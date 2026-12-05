# Cimelia Studio

Cimelia is a jewelry-making brand. This repo (`design4pro/studio.cimelia.pl`, private) holds its app, **Cimelia Studio**, and the agent team that builds it (`.claude/agents/`, overview in `docs/agents/README.md`). Sessions start as `chief`. Plans: `docs/plans/`. Deploy records: `docs/deploy/`. Features, MCP setup and deploy steps: `README.md`.

## App

- **Domain:** the live app is at https://studio.cimelia.pl. `inventory.cimelia.pl` and the `workers.dev` host answer with a 308 to studio (`REDIRECT_HOSTS`, `app/server/hosts.ts`). The Worker, D1 database and R2 bucket keep their `cimelia-inventory` names (see `wrangler.jsonc`).
- **Stack:** React Router 8 (framework mode, SSR) on Cloudflare Workers, Vite 8 + `@cloudflare/vite-plugin`, D1 + Drizzle, R2 (`IMAGES`), Better Auth (email/password, JWT, OAuth provider, MCP plugin), `@modelcontextprotocol/server`, shadcn/ui (Radix + Base UI, lucide) on Tailwind v4 (tokens are in `app/app.css`, there is no tailwind config), i18next en/pl, zod 4.
- **Entry:** `workers/app.ts` runs, in order: the 308 for old hosts, the 403 for a write from another origin (`app/server/origin-check.ts`), the CORS preflight for `/mcp` and `/.well-known`, the body-size check (`app/server/body-limit.ts`), then `/mcp`, `/.well-known`, `/api/auth` and React Router.
- **Service layer:** `app/server/inventory/*`, shared by the UI routes and the MCP tools (`app/server/mcp/`).
- **Import:** `app/server/import/` fetches shop pages (royal-stone.pl) and parses JSON-LD, OpenGraph and the attribute table. Fixtures are in `test/fixtures/`.
- **Tests:** Vitest runs inside workerd (`@cloudflare/vitest-plugin`) with D1 migrations applied (`test/apply-migrations.ts`).
- **Skills:** `react-router` and `shadcn` are in `.agents/skills/`, linked from `.claude/skills/`.

## Commands

pnpm only (never npm or yarn), from the repo root. Done = `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm test:e2e` pass.

```
pnpm lint                  # Biome; pnpm lint:fix applies safe fixes
pnpm typecheck
pnpm test                  # Vitest in workerd
pnpm test:e2e              # Playwright (chromium) on port 5180 with its own empty local D1; first run: pnpm exec playwright install chromium
pnpm dev                   # http://localhost:5173; needs .dev.vars and pnpm db:migrate:local
pnpm db:migrate:local
pnpm db:generate           # after editing app/server/db/schema.ts
pnpm run deploy            # production: the user's yes first
pnpm db:migrate:remote     # production: the user's yes first
wrangler secret ...        # production: the user's yes first
```

## Rules for every task

- Secrets (`.dev.vars`, `.env*`) are off limits: never read, copy, list or print them. When a tool call is denied, stop and report what was denied and why you needed it.
- The user's limits in a brief override an agent's own habits.
- If a `pnpm` script fails with a store or `node_modules` path you did not expect, stop and report it; do not reinstall.

<important if="you are adding or changing business logic used by a UI route or an MCP tool">
Put it in the service layer (`app/server/inventory/*`), not in routes or tools.
</important>

<important if="you are writing or changing a DB query on user data, including in an MCP tool">
Every DB query on user data is scoped by `userId`. No exceptions, including MCP tools.
</important>

<important if="you are adding or changing UI strings">
Every UI string goes into both `app/locales/en` and `app/locales/pl` (`locales.test.ts` checks key parity). Polish copy must read as native Polish.
</important>

<important if="you are changing the DB schema or migrations">
Edit `app/server/db/schema.ts`, then run `pnpm db:generate`. Never hand-edit applied migrations.
</important>

<important if="you are about to run a production action: pnpm run deploy, pnpm db:migrate:remote, wrangler secret, git push, a merge, or anything in Cloudflare that changes state">
It needs the user's explicit yes in chat, every time.
</important>

<important if="you are working on CI, branches, pull requests, merges or deploys">
`.github/workflows/ci.yml` runs the checks on every PR (today typecheck and tests), and as the `check` job of `deploy.yml`, so a red check blocks a deploy. A merge into `develop` deploys staging (https://preview-studio.cimelia.pl) and opens or updates the `develop` → `main` release PR. A merge into `main` deploys production (https://studio.cimelia.pl). Only the user merges into `main`; that merge is the production yes.
</important>

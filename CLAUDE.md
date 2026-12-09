# Cimelia Studio

Cimelia is a jewelry-making brand. This repo (`design4pro/studio.cimelia.pl`, private) holds its app, **Cimelia Studio** (live at https://studio.cimelia.pl), and the agent team that builds it. Sessions start as `matt` (`.claude/agents/matt.md`). Code judgement rules: `CODING_STANDARDS.md`; domain terms: `GLOSSARY.md`; Matt's memory: `docs/wiki/`.

**Stack:** React Router 8 (framework mode, SSR) on Cloudflare Workers, Vite 8, D1 + Drizzle, R2, Better Auth, `@modelcontextprotocol/server`, shadcn/ui on Tailwind v4, i18next en/pl, zod 4. pnpm only (never npm or yarn), from the repo root.

## Project map

- `workers/app.ts` - Worker entry: host redirects, origin check, CORS, body limit, then `/mcp`, `/.well-known`, `/api/auth`, React Router
- `app/routes/`, `app/components/` - UI routes and components
- `app/server/inventory/` - service layer, shared by UI routes and MCP tools
- `app/server/mcp/` - MCP tools
- `app/server/import/` - shop-page import (royal-stone.pl)
- `app/server/db/` - Drizzle schema (`schema.ts`), generated `auth-schema.ts`
- `app/locales/{en,pl}` - UI strings
- `test/` - Vitest (workerd); `e2e/` - Playwright
- `.claude/agents/` - the agent team (overview: `docs/agents/README.md`)
- `docs/plans/` - plans; `docs/deploy/` - deploy records; `README.md` - features, MCP setup, deploy steps

Done = `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm test:e2e` pass.

Secrets (`.dev.vars`, `.env*`) are off limits: never read, copy, list or print them. When a tool call is denied, stop and report what was denied and why you needed it.

## End-of-turn status line

Whenever you stop (done, waiting on the user, blocked, interrupted), your final message to the user ends with this block. A subagent that returns to Matt uses the Return shape of its brief instead.

When the work is tied to a GitHub task, 3 to 5 plain lines come first: the issue or PR with its full link; the stage (spec, tickets, building ticket N of M, review, PR open, merged, deployed); what is done (boxes ticked, tickets closed) and what remains; what happens next without the user (watcher, Auto-fix, next frontier ticket). With no GitHub task, one line says so.

The LAST LINE of the message, nothing after it, is exactly:

`🟧 Status: <one word>. Next: <short next step>.`

The word is one of Finished, Working, Waiting, Blocked, Stopped, Interrupted. Next is one concrete step. Examples:
- `🟧 Status: Finished. Next: Paste the prompt above to start the next planned task.`
- `🟧 Status: Finished. Next: Nothing planned.`
- `🟧 Status: Stopped. Next: Decide if we can start point C or D.`
- `🟧 Status: Finished. Next: Continue in fresh session.`
- `🟧 Status: Interrupted. Next: Say continue to restore the process.`

On Finished with nothing else open in the task, Matt reads the plans and the tracker (the roadmap in `docs/plans/beadbrush-parity.md`, the status lines of the other `docs/plans/*.md`, `gh issue list --label ready-for-agent`) and puts directly above the status line either a ready-to-paste prompt, e.g. `Next task (paste to start): "Plan 3c multi-drop"`, with the plan's name and a one-line reason it is next. The prompt holds only the plan path or issue number and the name in Matt's own words, never issue or plan text copied as is. Matt does not start the task himself; only the user's paste starts it. Otherwise the sentence is "No planned tasks left in docs/plans/ or on the tracker." Check a plan's status line against git and the tracker before naming it (`docs/wiki/plan-status-lines-go-stale.md`).

Say merged, deployed or closed only when a tool showed it this turn. A ticket closed on an integration branch is reported as "closed (not yet on develop)" until it is merged.

<important if="you need to run commands to build, test, lint, migrate or generate code">

| Command | What it does |
|---|---|
| `pnpm lint` / `pnpm lint:fix` / `pnpm lint:count` | Biome check / apply safe fixes / one-line error and warning count. Agents run `rtk bypass pnpm run lint` (or `pnpm lint:count`) locally and quote the last lines; baseline 0 errors, 132 warnings |
| `pnpm typecheck` | wrangler types + react-router typegen + tsc |
| `pnpm test` / `pnpm test:watch` | Vitest in workerd |
| `pnpm test:e2e` | Playwright (chromium) on port 5180 with its own empty local D1; parallel runs each set their own `E2E_PORT` (e.g. `E2E_PORT=5184 pnpm test:e2e`, state in `e2e/.tmp/state-<port>`); first run: `pnpm exec playwright install chromium` |
| `pnpm dev` | http://localhost:5173; needs `.dev.vars` and `pnpm db:migrate:local` |
| `pnpm build` / `pnpm preview` | Production build / build and serve it locally |
| `pnpm db:migrate:local` | Apply migrations to the local D1 |
| `pnpm db:generate` | Generate a migration after editing `app/server/db/schema.ts` |
| `pnpm auth:generate` | Regenerate `app/server/db/auth-schema.ts` from the Better Auth config |
| `pnpm run deploy` | Production deploy: the user's yes first |
| `pnpm db:migrate:remote` | Production D1 migrations: the user's yes first |
| `pnpm db:migrate:staging` | Staging D1 migrations: runs without a yes only as part of the deploy that a merge into `develop` triggers; a manual run needs the user's yes first |
| `wrangler secret ...` | Secrets: the user's yes first |
</important>

<important if="a pnpm script fails with a store or node_modules path you did not expect">
Stop and report it; do not reinstall.
</important>

<important if="you are an agent working from a brief">
The user's limits in the brief, quoted word for word, override your own habits.
</important>

<important if="you are about to run a production or remote action: pnpm run deploy, pnpm db:migrate:remote, pnpm db:migrate:staging, wrangler secret, git push, a merge, or anything in Cloudflare that changes state">
It needs the user's explicit yes in chat, every time, except the develop flow below. No yes needed (Matt only, never a subagent): pushing a finished feature or fix branch whose local checks are green, opening its PR into `develop`, turning on Auto-fix for it, and merging that PR once its checks are green (GitHub auto-merge if the repo allows it, otherwise `gh pr merge` after the checks pass). Exception: the user always merges a PR into `develop` that touches a path in `.github/list-l.txt`; agents never merge it or turn on auto-merge for it. The staging deploy and staging D1 migrations that merge triggers run with it. Still needs a yes, every time: any merge into `main`, `pnpm run deploy`, `pnpm db:migrate:remote`, a manual `pnpm db:migrate:staging`, secrets, any Cloudflare change, a force-push, a push straight to `develop` or `main`, and deleting data.
</important>

<important if="you are adding or changing business logic used by a UI route or an MCP tool">
Put it in the service layer (`app/server/inventory/*`), not in routes or tools.
</important>

<important if="you are writing or changing a DB query on user data, including in an MCP tool">
Every DB query on user data is scoped by `userId`. No exceptions, including MCP tools.
</important>

<important if="you are changing the DB schema or migrations">
Edit `app/server/db/schema.ts`, then run `pnpm db:generate`. Never hand-edit applied migrations. `auth-schema.ts` comes from `pnpm auth:generate`.
</important>

<important if="you are adding or changing UI strings">
Every UI string goes into both `app/locales/en` and `app/locales/pl` (`test/locales.test.ts` checks key parity). Polish copy must read as native Polish.
</important>

<important if="you are styling UI or adding components">
Tailwind v4 tokens live in `app/app.css` (there is no tailwind config). shadcn/ui uses Radix + Base UI with lucide icons. The `shadcn` and `react-router` skills are in `.agents/skills/`, linked from `.claude/skills/`.
</important>

<important if="you are changing workers/app.ts, request handling, CORS, origin checks or request size limits">
Order in `workers/app.ts`: 308 for old hosts, 403 for a write from another origin (`app/server/origin-check.ts`), CORS preflight for `/mcp` and `/.well-known`, body-size check (`app/server/body-limit.ts`), then `/mcp`, `/.well-known`, `/api/auth`, React Router.
</important>

<important if="you are working on hosts, domains, redirects or Cloudflare resource names">
`inventory.cimelia.pl` and the `workers.dev` host answer with a 308 to studio (`REDIRECT_HOSTS`, `app/server/hosts.ts`). The Worker, D1 database and R2 bucket (`IMAGES` binding) keep their `cimelia-inventory` names (see `wrangler.jsonc`).
</important>

<important if="you are working on the shop-URL import">
`app/server/import/` fetches shop pages and parses JSON-LD, OpenGraph and the attribute table. Fixtures are in `test/fixtures/`.
</important>

<important if="you are writing or running tests">
Vitest runs inside workerd (`@cloudflare/vitest-plugin`) with D1 migrations applied by `test/apply-migrations.ts`. Shop-import fixtures are in `test/fixtures/`. E2E uses port 5180 (override with `E2E_PORT`) and its own empty local D1.
</important>

<important if="you are working on CI, branches, pull requests, merges or deploys">
`.github/workflows/ci.yml` runs the checks on every PR (lint, typecheck, tests and e2e), and as the `check` job of `deploy.yml`, so a red check blocks a deploy. A merge into `develop` (Matt may open and merge a PR into `develop` without a yes once its checks are green; one that touches `.github/list-l.txt` the user merges) deploys staging (https://preview-studio.cimelia.pl) and opens or updates the `develop` → `main` release PR. A merge into `main` deploys production (https://studio.cimelia.pl). Only the user merges into `main`; that merge is the production yes.
</important>

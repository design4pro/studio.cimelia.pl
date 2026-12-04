# Cimelia Studio (app)

The full feature list, MCP setup and deploy steps are in `README.md`. Team rules are in `../CLAUDE.md`. Run scripts from the project root with `pnpm --dir studio <script>`.

- **Domain:** the live app is at `studio.cimelia.pl`. `inventory.cimelia.pl` and the `workers.dev` host answer with a 308 to studio (`REDIRECT_HOSTS`, `app/server/hosts.ts`). The Worker, D1 database and R2 bucket keep their `cimelia-inventory` names (see `wrangler.jsonc`).
- **Stack:** React Router 8 (framework mode, SSR) on Cloudflare Workers, Vite 8 + `@cloudflare/vite-plugin`, D1 + Drizzle, R2 (`IMAGES`), Better Auth (email/password, JWT, OAuth provider, MCP plugin), `@modelcontextprotocol/server`, shadcn/ui (Radix + Base UI, lucide) on Tailwind v4 (tokens are in `app/app.css`, there is no tailwind config), i18next en/pl, zod 4.
- **Entry:** `workers/app.ts` runs, in order: the 308 for old hosts (`REDIRECT_HOSTS`, `app/server/hosts.ts`), the 403 for a write from another origin (`app/server/origin-check.ts`), the CORS preflight for `/mcp` and `/.well-known`, the body-size check (`app/server/body-limit.ts`), then `/mcp`, `/.well-known`, `/api/auth` and React Router.
- **Service layer:** `app/server/inventory/*`. It is shared by the UI routes and the MCP tools (`app/server/mcp/`). Put business logic here, not in routes or tools.
- **Import:** `app/server/import/` fetches shop pages (royal-stone.pl) and parses JSON-LD, OpenGraph and the attribute table. Fixtures are in `test/fixtures/`.
- **Tests:** Vitest runs inside workerd (`@cloudflare/vitest-plugin`) with D1 migrations applied (`test/apply-migrations.ts`). Run them with `pnpm --dir studio test`.
- **Dev:** `pnpm --dir studio dev` on http://localhost:5173. Needs `.dev.vars` and `pnpm --dir studio db:migrate:local`.
- **Skills:** `react-router` and `shadcn` are in `.agents/skills/` (and linked from the root `.claude/skills/`). The shadcn MCP server is available.

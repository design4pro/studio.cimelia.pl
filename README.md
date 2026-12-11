# Cimelia Studio

Cimelia Studio keeps an inventory of jewelry-making supplies: Toho and Miyuki seed beads, threads, cords, findings and tools. It runs on Cloudflare Workers. The app is live at `https://studio.cimelia.pl`. The old addresses `https://inventory.cimelia.pl` and `https://cimelia-inventory.design4pro.workers.dev` redirect (308) to the same path on studio. The Worker, D1 database and R2 bucket keep their `cimelia-inventory` names. AI agents can search and update the inventory over MCP.

- **Stack:** React Router 8 (framework mode) on Cloudflare Workers, D1 (Drizzle ORM), R2 for photos, Better Auth, shadcn/ui with Tailwind v4.
- **Languages:** English (default) and Polish. The language is taken from the user's saved setting, then the `lng` cookie, then the browser.
- **Users:** every user has their own stock. All queries are scoped by `userId`.

## Features

- Sign in with email and password. Signup is closed unless the Worker var `SIGNUP_OPEN` is `true`; `pnpm dev` and the tests set it, production and staging do not. Sign-in and signup are rate limited per visitor IP ([ADR 0015](docs/adr/0015-closed-signup-and-d1-rate-limit.md)).
- Inventory list with search, filters (category, location, color family, finish, low stock), sorting, and grid and table views.
- Items with bead details (code, size 8/0, mm, hole, shape, finish, color), package size, price and photo.
- Stock changes (purchase, used, correction, gift) with full history. Quantity never goes below zero.
- **Import from a shop link** (e.g. royal-stone.pl). The parser reads JSON-LD, OpenGraph and the shop's attribute table, suggests a category and copies the photo to R2. If you already have the item, you can add the new package to it instead.
- Low stock list with how much to buy, categories (a tree), locations, settings.
- **MCP server** at `/mcp` with OAuth 2.1 through Better Auth (dynamic client registration, PKCE, consent page).

## Development

```bash
pnpm install
cp .dev.vars.example .dev.vars   # set BETTER_AUTH_SECRET (openssl rand -base64 32)
pnpm db:migrate:local
pnpm dev                          # http://localhost:5173
```

Other scripts:

| Command | What it does |
| --- | --- |
| `pnpm typecheck` | Generates Wrangler and route types, then runs `tsc` |
| `pnpm test` | Runs Vitest inside the Workers runtime (service layer, import parser, locale keys) |
| `pnpm db:generate` | Creates a Drizzle migration from `app/server/db/schema.ts` |
| `pnpm auth:generate` | Regenerates the Better Auth tables in `app/server/db/auth-schema.ts` |

Layout:

```
workers/app.ts              request router: /api/auth, /.well-known, /mcp, then React Router
app/server/auth*.ts         Better Auth (email/password, JWT, OAuth provider for MCP)
app/server/inventory/       service layer used by both the UI and the MCP tools
app/server/import/          product-page fetcher and parser
app/server/mcp/             MCP server and tools
app/routes/                 pages
app/locales/{en,pl}/        translations
```

## Connecting an AI agent (MCP)

The MCP URL is `https://studio.cimelia.pl/mcp`. It is also shown in **Settings**. A connector added with the old `https://inventory.cimelia.pl/mcp` URL stops working. First Disconnect the old entry in **Settings → Connected apps**. Then remove the connector (`claude mcp remove cimelia`) and add it again with the studio URL.

- **Claude Code:**
  ```bash
  claude mcp add --transport http cimelia https://studio.cimelia.pl/mcp
  ```
  Then run `/mcp` in Claude Code to sign in.
- **Claude.ai:** go to Settings → Connectors → Add custom connector and paste the URL.

The client opens the sign-in page and then asks you to allow access. To disconnect a client, use **Settings → Connected apps**.

Tools: `search_items`, `get_item`, `create_item`, `update_item`, `adjust_stock`, `archive_item`, `import_from_url`, `list_categories`, `create_category`, `list_locations`, `create_location`, `low_stock_report`, `search_catalog`, `import_to_catalog`, `list_designs`, `get_design_materials`. Resource: `inventory://summary`. The bead catalog is separate from stock: `search_catalog` lists catalog beads with colour, approximate geometry and the linked stock item; `import_to_catalog` previews or saves a shop product as a catalog bead (colour is sampled later in the app); `create_item` links a new item to the catalog bead with the same brand + code. `list_designs` and `get_design_materials` are read-only: they list the bead designs and say what one needs, has and lacks per colour; subtracting a design from stock is done in the app. Archiving is the only removal and can be undone. MCP cannot delete items.

## Deployment (Cloudflare)

These steps create real Cloudflare resources:

```bash
# From the app root. Call wrangler directly: under pnpm 11, pnpm exec/run reinstall first.
env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler d1 create cimelia-inventory --env-file /dev/null --env production   # put the database_id into wrangler.jsonc
env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler r2 bucket create cimelia-inventory-images --env-file /dev/null --env production
env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler secret put BETTER_AUTH_SECRET --env-file /dev/null --env production
env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler d1 migrations apply cimelia-inventory --remote --env-file /dev/null --config wrangler.jsonc --env production
```

For staging, use `--env staging` and the names in `env.staging` of `wrangler.jsonc`. The D1 database, R2 bucket and secret already exist. Deploys run in GitHub Actions (`.github/workflows/deploy.yml`): merging into `develop` deploys staging, merging into `main` deploys production. The workflow applies pending D1 migrations before each upload. After first-time setup, do not apply remote migrations by hand: outside the workflow, run them only as a row of the staging runbook (`docs/deploy/studio-staging-runbook.md` in the parent cimelia.pl folder), with the user's yes. To check a build locally, use `pnpm build:staging` or `pnpm build:production`.

### Domain

DNS for `cimelia.pl` is on Cloudflare (moved from OVH on 2026-12-02, all records DNS only). The Worker is attached as two Custom Domains through `routes` in `wrangler.jsonc`: `studio.cimelia.pl` (the app; `BETTER_AUTH_URL` is `https://studio.cimelia.pl`) and `inventory.cimelia.pl`, which stays attached only to answer with the redirect (`REDIRECT_HOSTS`). The apex and `www` are separate records. When the Shopify store is connected, change them in Cloudflare DNS and leave the `studio` and `inventory` subdomains alone.

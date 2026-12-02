# Cimelia Inventory

An inventory of jewelry-making supplies: Toho and Miyuki seed beads, threads, cords, findings and tools. It runs on Cloudflare Workers at `https://cimelia-inventory.design4pro.workers.dev` (planned address: `https://inventory.cimelia.pl`). AI agents can search and update the inventory over MCP.

- **Stack:** React Router 8 (framework mode) on Cloudflare Workers, D1 (Drizzle ORM), R2 for photos, Better Auth, shadcn/ui with Tailwind v4.
- **Languages:** English (default) and Polish. The language is taken from the user's saved setting, then the `lng` cookie, then the browser.
- **Users:** every user has their own stock. All queries are scoped by `userId`.

## Features

- Sign up and sign in with email and password.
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

The MCP URL is `https://inventory.cimelia.pl/mcp`. It is also shown in **Settings**.

- **Claude Code:**
  ```bash
  claude mcp add --transport http cimelia https://inventory.cimelia.pl/mcp
  ```
  Then run `/mcp` in Claude Code to sign in.
- **Claude.ai:** go to Settings → Connectors → Add custom connector and paste the URL.

The client opens the sign-in page and then asks you to allow access. To disconnect a client, use **Settings → Connected apps**.

Tools: `search_items`, `get_item`, `create_item`, `update_item`, `adjust_stock`, `archive_item`, `import_from_url`, `list_categories`, `create_category`, `list_locations`, `create_location`, `low_stock_report`. Resource: `inventory://summary`. Archiving is the only removal and can be undone. MCP cannot delete items.

## Deployment (Cloudflare)

These steps create real Cloudflare resources:

```bash
pnpm exec wrangler d1 create cimelia-inventory        # put the database_id into wrangler.jsonc
pnpm exec wrangler r2 bucket create cimelia-inventory-images
pnpm exec wrangler secret put BETTER_AUTH_SECRET
pnpm db:migrate:remote
pnpm run deploy
```

The D1 database, R2 bucket and secret already exist; later deploys only need `pnpm db:migrate:remote` (when there are new migrations) and `pnpm run deploy`.

### Moving to inventory.cimelia.pl

DNS for `cimelia.pl` is currently at OVH, and a Worker Custom Domain needs the zone on Cloudflare. Once it is there (with the Shopify apex and `www` records copied over unchanged):

1. In `wrangler.jsonc`, uncomment `routes` and set `BETTER_AUTH_URL` to `https://inventory.cimelia.pl`.
2. `pnpm run deploy`.
3. Reconnect MCP clients with the new URL (tokens are tied to the old address).

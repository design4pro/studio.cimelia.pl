import path from "node:path";
import { cloudflare } from "@cloudflare/vite-plugin";
import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

// Vite config for the e2e dev server only (playwright.config.ts passes it with `--config`). Same plugins as the
// root vite.config.ts, but the Worker comes from e2e/wrangler.e2e.jsonc and its local D1 and R2 state is kept in
// the git-ignored e2e/.tmp/state-<port>, never in the developer's .wrangler/ state. E2E_PORT (default 5180, set by
// playwright.config.ts) picks the port, the state dir and the Worker's BETTER_AUTH_URL, so parallel runs do not collide.
const root = path.resolve(import.meta.dirname, "..");
const port = Number(process.env.E2E_PORT ?? 5180);

export default defineConfig({
  root,
  // Its own optimised-deps cache per port: playwright.config.ts starts the server with `--force`, which empties it, and
  // that must not pull the deps from under another run or the developer's own `pnpm dev`.
  cacheDir: path.join(root, `node_modules/.vite-e2e-${port}`),
  plugins: [
    cloudflare({
      viteEnvironment: { name: "ssr" },
      configPath: path.join(root, "e2e/wrangler.e2e.jsonc"),
      // The tests make their own accounts, all from one IP, so signup is open and the rate limit off here.
      config: (config) => ({
        vars: { ...config.vars, BETTER_AUTH_URL: `http://localhost:${port}`, SIGNUP_OPEN: "true", AUTH_RATE_LIMIT: "off" },
      }),
      persistState: { path: path.join(root, `e2e/.tmp/state-${port}`) },
      inspectorPort: false,
    }),
    tailwindcss(),
    reactRouter(),
  ],
  resolve: { tsconfigPaths: true },
  server: {
    fs: {
      // Same deny list as the root vite.config.ts (it replaces Vite's defaults, so they are listed again).
      deny: [".env", ".env.*", "*.{crt,pem,key,p12,pfx,cer,der}", ".npmrc", ".yarnrc.yml", "**/.git/**", ".dev.vars*"],
    },
  },
});

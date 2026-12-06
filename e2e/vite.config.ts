import path from "node:path";
import { cloudflare } from "@cloudflare/vite-plugin";
import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

// Vite config for the e2e dev server only (playwright.config.ts passes it with `--config`). Same plugins as the
// root vite.config.ts, but the Worker comes from e2e/wrangler.e2e.jsonc and its local D1 and R2 state is kept in
// the git-ignored e2e/.tmp/state, never in the developer's .wrangler/ state.
const root = path.resolve(import.meta.dirname, "..");

export default defineConfig({
  root,
  plugins: [
    cloudflare({
      viteEnvironment: { name: "ssr" },
      configPath: path.join(root, "e2e/wrangler.e2e.jsonc"),
      persistState: { path: path.join(root, "e2e/.tmp/state") },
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

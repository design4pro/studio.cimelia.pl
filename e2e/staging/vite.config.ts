// LOCAL SMOKE ONLY (plan docs/plans/studio-staging.md §6.3, rows L1 to L9). Same as ../../vite.config.ts (its
// `server` block, file-serving deny list included, is reused as is), but the Cloudflare plugin reads
// e2e/staging/wrangler.jsonc (APP_ENV "staging", the local Access stub) and keeps its D1/R2 state in e2e/.tmp/
// (git-ignored), apart from the user's own local database. Run through e2e/staging/dev.sh.
import { reactRouter } from "@react-router/dev/vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import base from "../../vite.config";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));

export default defineConfig({
  root: ROOT,
  plugins: [
    cloudflare({
      viteEnvironment: { name: "ssr" },
      configPath: ROOT + "e2e/staging/wrangler.jsonc",
      persistState: { path: ROOT + "e2e/.tmp/staging-state" },
    }),
    tailwindcss(),
    reactRouter(),
  ],
  resolve: base.resolve,
  // cors: false, as in e2e/domain-switch/vite.config.ts: Vite's own CORS middleware would answer in front of the
  // Worker. Off, the Worker's headers are the only CORS headers, as on staging.
  server: { ...base.server, cors: false },
  preview: { cors: false },
});

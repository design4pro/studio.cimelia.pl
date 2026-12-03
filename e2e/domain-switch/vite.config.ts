// LOCAL SMOKE ONLY (plan docs/plans/studio-domain-switch.md §6.3, rows L1–L8). Same as ../../vite.config.ts
// (its `server` block, file-serving deny list included, is reused as is), but the Cloudflare plugin reads
// e2e/domain-switch/wrangler.jsonc (see the comment there) and keeps its local D1/R2 state in e2e/.tmp/
// (git-ignored), apart from the user's own local database. Run through e2e/domain-switch/dev.sh.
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
      configPath: ROOT + "e2e/domain-switch/wrangler.jsonc",
      persistState: { path: ROOT + "e2e/.tmp/domain-switch-state" },
    }),
    tailwindcss(),
    reactRouter(),
  ],
  resolve: base.resolve,
  // cors: false. Vite's own CORS middleware (default since Vite 6) reflects Access-Control-Allow-Origin for any
  // localhost / 127.0.0.1 origin, in front of the Worker. Production has no Vite in front, so with it on, a
  // cross-origin fetch that production blocks succeeds here (seen in row L6 run 1a). Off, the Worker's own
  // headers are the only CORS headers, as in production.
  server: { ...base.server, cors: false },
  preview: { cors: false },
});

import type { Config } from "@react-router/dev/config";

export default {
  // Config options...
  // Server-side render by default, to enable SPA mode set this to `false`
  ssr: true,
  future: {
    // Vite's dev optimiser scans the client entry and every route module at startup. Without it, it finds a route's
    // dependencies only on that route's first visit, re-bundles them all and reloads every open page (cold-start
    // flakes in e2e, see e2e/tests/dev-server.cold.spec.ts).
    unstable_optimizeDeps: true,
  },
} satisfies Config;

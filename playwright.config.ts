import { defineConfig, devices } from "@playwright/test";
import { checkLoad } from "./e2e/load-gate";

// Refuses a local run on a loaded machine, before any migration or dev server starts (E2E_ANY_LOAD=1 overrides).
checkLoad();

// Port 5180 is for e2e only; 5173 is the developer's own `pnpm dev`. Parallel runs (one per builder worktree) each set
// their own E2E_PORT; the port also names the local D1/R2 state dir, so runs never share state.
const PORT = Number(process.env.E2E_PORT ?? 5180);
const STATE = `e2e/.tmp/state-${PORT}`;
const WRANGLER_CONFIG = "e2e/wrangler.e2e.jsonc";

export default defineConfig({
  testDir: "./e2e/tests",
  outputDir: "./test-results",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "en-US",
    trace: "retain-on-failure",
  },
  projects: [
    // Runs alone on the cold dev server before the rest (see e2e/tests/dev-server.cold.spec.ts).
    { name: "cold-start", testMatch: /\.cold\.spec\.ts$/, use: { ...devices["Desktop Chrome"] } },
    { name: "chromium", testIgnore: /\.cold\.spec\.ts$/, dependencies: ["cold-start"], use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    // Start from an empty local D1 every run, apply the migrations to it, then start the dev server on the same state.
    // `--force` empties Vite's optimised-deps cache, so every run starts cold, as in CI.
    command: [
      `rm -rf ${STATE}`,
      `pnpm exec wrangler d1 migrations apply DB --local --config ${WRANGLER_CONFIG} --persist-to ${STATE}`,
      `pnpm exec react-router dev . --config e2e/vite.config.ts --port ${PORT} --strictPort --force`,
    ].join(" && "),
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      // Throwaway value for this local, empty database only. Read from the process env because of `secrets.required`
      // in e2e/wrangler.e2e.jsonc.
      BETTER_AUTH_SECRET: "e2e-only-throwaway-secret-not-used-anywhere-else",
      // Read by e2e/vite.config.ts: the Worker's own origin and state dir follow the port.
      E2E_PORT: String(PORT),
    },
  },
});

import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig(async () => {
  const migrations = await readD1Migrations(path.join(import.meta.dirname, "migrations"));
  return {
    plugins: [
      cloudflareTest({
        // environment "" pins the top level (production) config, even when CLOUDFLARE_ENV is exported
        // (plan docs/plans/studio-staging.md §3.3, P3).
        wrangler: { configPath: "./wrangler.jsonc", environment: "" },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret",
            BETTER_AUTH_URL: "http://localhost:5173",
            // Test-only hosts (plan studio-domain-switch §3.5), so entry tests drive the redirect and the
            // extra trusted origin without depending on the shipped wrangler.jsonc values.
            AUTH_EXTRA_ORIGINS: "https://extra.example.test",
            REDIRECT_HOSTS: "legacy.example.test",
          },
        },
      }),
    ],
    resolve: { alias: { "~": path.join(import.meta.dirname, "app") } },
    test: {
      include: ["test/**/*.test.ts"],
      setupFiles: ["./test/apply-migrations.ts"],
      testTimeout: 20_000,
      // Opt-in wall-clock budgets (test/beading-photo-pattern.test.ts), off unless STRICT_SPEED is set.
      provide: { strictSpeed: Boolean(process.env.STRICT_SPEED) },
      deps: { optimizer: { ssr: { enabled: true, include: ["lucide-react", "radix-ui", "@base-ui/react"] } } },
    },
  };
});

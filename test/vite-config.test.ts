/**
 * What the committed vite.config.ts adds to the Worker config (docs/adr/0015): the dev server opens signup, and a build
 * or a preview adds nothing, so a built config holds only the vars wrangler.jsonc sets. The Vite plugins are stubbed:
 * they need Node, and only the config file's own functions are under test.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("vite", () => ({ defineConfig: (config: unknown) => config }));
vi.mock("@cloudflare/vite-plugin", () => ({ cloudflare: (options: unknown) => ({ name: "cloudflare", options }) }));
vi.mock("@react-router/dev/vite", () => ({ reactRouter: () => ({ name: "react-router" }) }));
vi.mock("@tailwindcss/vite", () => ({ default: () => ({ name: "tailwindcss" }) }));

const { default: viteConfig } = await import("../vite.config");

type Run = { command: "serve" | "build"; isPreview?: boolean };
type Stub = {
  name: string;
  config?: (config: object, run: Run) => void;
  options?: { config: (worker: { vars: Record<string, string> }) => object };
};

/** What vite.config.ts adds to the Worker config for one way of running Vite. */
function addedFor(run: Run) {
  const plugins = (viteConfig as unknown as { plugins: Stub[] }).plugins;
  plugins.find((p) => p.name === "cimelia:mark-dev-server")!.config!({}, run);
  return plugins.find((p) => p.name === "cloudflare")!.options!.config({ vars: { APP_ENV: "development" } });
}

describe("vite.config.ts", () => {
  it("decision 1: the dev server opens signup and keeps the other vars", () => {
    expect(addedFor({ command: "serve", isPreview: false })).toEqual({ vars: { APP_ENV: "development", SIGNUP_OPEN: "true" } });
  });

  it("decision 1: a build leaves SIGNUP_OPEN out", () => {
    expect(addedFor({ command: "build", isPreview: false })).toEqual({});
  });

  it("decision 1: a preview of a build, which Vite also runs as `serve`, leaves SIGNUP_OPEN out", () => {
    expect(addedFor({ command: "serve", isPreview: true })).toEqual({});
  });
});

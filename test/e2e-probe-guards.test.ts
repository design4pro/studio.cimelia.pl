import { describe, expect, it } from "vitest";

// Static guard on the Playwright probe scripts in e2e/designer-probes/. They run through the Playwright
// MCP's `browser_run_code_unsafe`, whose default page can hold the user's real :5173 session. So every
// probe must (1) refuse a non-local BASE / TRUSTED_ORIGIN, and (2) never copy cookies out of the MCP's
// default page: a session comes only from the context `e2e/designer-login.js` tagged with LABEL.
// Read through Vite (?raw) because the tests run in workerd, which has no host file system.
const probes = import.meta.glob("../e2e/designer-probes/*.js", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
// Domain-switch smoke probes (e2e/domain-switch.smoke.md, rows L1–L8) follow the same rules.
const domainSwitchProbes = import.meta.glob("../e2e/domain-switch/probes/*.js", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;
// OAuth revoke smoke probe (e2e/oauth-revoke.smoke.md, rows S1–S6) follows the same rules.
const oauthRevokeProbes = import.meta.glob("../e2e/oauth-revoke/probes/*.js", { query: "?raw", import: "default", eager: true }) as Record<
  string,
  string
>;
const entries = Object.entries({ ...probes, ...domainSwitchProbes, ...oauthRevokeProbes }).map(
  ([file, src]) => [file.split("/").slice(-2).join("/"), src] as const,
);

// The same literal designer-login.js uses.
const LOCAL_SRC = String.raw`const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;`;
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;

describe("e2e/designer-probes guards", () => {
  it("finds the probe scripts", () => {
    expect(Object.keys(probes).length).toBeGreaterThanOrEqual(19);
    expect(Object.keys(domainSwitchProbes).length).toBeGreaterThanOrEqual(6);
    expect(Object.keys(oauthRevokeProbes).length).toBeGreaterThanOrEqual(1);
  });

  it.each(entries.filter(([name]) => name.startsWith("probes/")))(
    "%s checks every other local origin it declares with LOCAL",
    (_name, src) => {
      for (const v of ["OLD", "HELPER"]) {
        if (new RegExp(`const ${v}\\b`).test(src)) expect(src).toMatch(new RegExp(`!LOCAL\\.test\\(${v}\\)|const BASE = ${v};`));
      }
    },
  );

  it.each(entries)("%s declares the LOCAL regex and checks BASE with it", (_name, src) => {
    expect(src).toContain(LOCAL_SRC);
    expect(src).toMatch(/!LOCAL\.test\(BASE\)/);
  });

  it.each(entries.filter(([, src]) => /const TRUSTED_ORIGIN\b/.test(src)))("%s checks TRUSTED_ORIGIN with LOCAL", (_name, src) => {
    expect(src).toMatch(/!LOCAL\.test\(TRUSTED_ORIGIN\)/);
  });

  it.each(entries)("%s never reads cookies from the MCP's default page", (_name, src) => {
    expect(src).not.toMatch(/page\.context\(\)\s*\.cookies\(/);
    // Also via the default page's own context method chain split over lines, e.g. `page\n.context()\n.cookies()`.
    expect(src.replace(/\s+/g, "")).not.toContain("page.context().cookies(");
  });

  it.each(entries.filter(([, src]) => /addCookies\(/.test(src)))(
    "%s copies cookies only from the LABEL context, and fails without it",
    (_name, src) => {
      expect(src).toMatch(/__e2eLabel === LABEL/);
      expect(src).toMatch(/if \(!\w+\) throw new Error\(`no context tagged \$\{LABEL\}/);
    },
  );

  it("the LOCAL regex accepts local origins and rejects near misses", () => {
    expect(LOCAL.test("http://localhost:5173")).toBe(true);
    expect(LOCAL.test("http://127.0.0.1:4173")).toBe(true);
    for (const miss of [
      "https://inventory.cimelia.pl",
      "http://localhost.evil.test:5173",
      "http://localhost:5173.evil.test",
      "http://localhost:5173/",
      "https://localhost:5173",
      "http://localhost",
      "http://127.0.0.10:5173",
      "http://localhost:<PORT>",
    ])
      expect(LOCAL.test(miss), miss).toBe(false);
  });
});

/**
 * The shipped wrangler.jsonc (plan docs/plans/studio-domain-switch.md §3.5). The other tests run with the
 * test hosts from vitest.config.ts, so this is the one check that the real `vars` parse: a bad value would
 * make every request fail in production (fail closed). Read with Vite `?raw`; workerd has no file access.
 */
import { describe, expect, it } from "vitest";
import raw from "../wrangler.jsonc?raw";
import { parseHostConfig } from "~/server/hosts";

/** Removes // and /* *\/ comments outside strings ("https://…" keeps its slashes). */
function stripJsonComments(text: string) {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j;
    } else if (c === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
    } else if (c === "/" && text[i + 1] === "*") {
      i = text.indexOf("*/", i + 2) + 1;
      if (i === 0) throw new Error("unclosed comment");
    } else {
      out += c;
    }
  }
  return out;
}

type WranglerConfig = {
  name: string;
  vars: { BETTER_AUTH_URL: string; AUTH_EXTRA_ORIGINS?: string; REDIRECT_HOSTS?: string };
  preview_urls?: boolean;
  workers_dev?: boolean;
  routes: { pattern: string; custom_domain?: boolean }[];
};

const config = JSON.parse(stripJsonComments(raw)) as WranglerConfig;

/** The account's workers.dev subdomain (Cloudflare dashboard → Workers → Subdomain). Not in wrangler.jsonc. */
const WORKERS_DEV_SUFFIX = ".design4pro.workers.dev";

/**
 * Deploy B rules (plan docs/plans/studio-domain-switch.md §3.6, §8 Q2), as a list of broken rules so the
 * tests below can show each rule firing on a config mutated in memory. Empty list = the config is a valid B.
 * The comma list is split here on purpose, not through parseHostConfig: that function throws on some of
 * these breaks (main host in REDIRECT_HOSTS), and the point is to name the broken rule.
 */
function deployBProblems(c: WranglerConfig): string[] {
  const split = (v: string | undefined) =>
    (v ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const redirectHosts = split(c.vars.REDIRECT_HOSTS);
  const customDomains = c.routes.filter((r) => r.custom_domain).map((r) => r.pattern.toLowerCase());
  const workersDevHost = `${c.name}${WORKERS_DEV_SUFFIX}`;
  const mainHost = new URL(c.vars.BETTER_AUTH_URL).hostname;
  const problems: string[] = [];

  for (const host of redirectHosts) {
    if (!customDomains.includes(host) && host !== workersDevHost) {
      problems.push(`REDIRECT_HOSTS ${host} is neither a custom domain nor ${workersDevHost}`);
    }
  }
  if (redirectHosts.includes(workersDevHost) && c.workers_dev !== true) {
    problems.push(`REDIRECT_HOSTS lists ${workersDevHost} but workers_dev is not true`);
  }
  for (const required of ["inventory.cimelia.pl", workersDevHost]) {
    if (!redirectHosts.includes(required)) problems.push(`REDIRECT_HOSTS is missing ${required}`);
  }
  if (split(c.vars.AUTH_EXTRA_ORIGINS).length > 0) problems.push("AUTH_EXTRA_ORIGINS is not empty");
  if (!customDomains.includes(mainHost)) problems.push(`main host ${mainHost} is not a custom domain`);
  if (redirectHosts.includes(mainHost)) problems.push(`main host ${mainHost} is in REDIRECT_HOSTS`);
  return problems;
}

/** A deep copy of the shipped config with one change applied (in memory; the file is never written). */
function mutated(change: (c: WranglerConfig) => void): WranglerConfig {
  const copy = structuredClone(config);
  change(copy);
  return copy;
}

describe("wrangler.jsonc as shipped", () => {
  it("its host vars pass parseHostConfig, with an https main origin", () => {
    const hosts = parseHostConfig(config.vars);
    expect(hosts.canonicalOrigin).toMatch(/^https:\/\//);
  });

  it("the main host is one of the Worker's custom domains", () => {
    const host = new URL(config.vars.BETTER_AUTH_URL).hostname;
    expect(config.routes.filter((r) => r.custom_domain).map((r) => r.pattern)).toContain(host);
  });

  it("preview URLs are off (they would serve the app on a host outside the host config)", () => {
    expect(config.preview_urls).toBe(false);
  });
});

describe("wrangler.jsonc pins Deploy B hosts (plan §3.6)", () => {
  it("the shipped config breaks no Deploy B rule", () => {
    expect(deployBProblems(config)).toEqual([]);
  });

  // Mutation proof: each break below, applied to an in-memory copy, must be caught.
  it.each<[string, (c: WranglerConfig) => void, string]>([
    [
      "the workers.dev host dropped from REDIRECT_HOSTS",
      (c) => (c.vars.REDIRECT_HOSTS = "inventory.cimelia.pl"),
      "REDIRECT_HOSTS is missing cimelia-inventory.design4pro.workers.dev",
    ],
    [
      "workers_dev set to false while its host is listed",
      (c) => (c.workers_dev = false),
      "REDIRECT_HOSTS lists cimelia-inventory.design4pro.workers.dev but workers_dev is not true",
    ],
    [
      "inventory dropped from REDIRECT_HOSTS",
      (c) => (c.vars.REDIRECT_HOSTS = "cimelia-inventory.design4pro.workers.dev"),
      "REDIRECT_HOSTS is missing inventory.cimelia.pl",
    ],
    [
      "inventory's custom-domain route removed (no route left to answer with the 308)",
      (c) => (c.routes = c.routes.filter((r) => r.pattern !== "inventory.cimelia.pl")),
      "REDIRECT_HOSTS inventory.cimelia.pl is neither a custom domain nor cimelia-inventory.design4pro.workers.dev",
    ],
    [
      // Near miss: a workers.dev host on another account subdomain is not the Worker's host.
      "a workers.dev host on another account subdomain",
      (c) => (c.vars.REDIRECT_HOSTS = "inventory.cimelia.pl,cimelia-inventory.other.workers.dev"),
      "REDIRECT_HOSTS cimelia-inventory.other.workers.dev is neither a custom domain nor cimelia-inventory.design4pro.workers.dev",
    ],
    [
      // Near miss: a host that only ends like a custom domain.
      "a look-alike of a custom domain",
      (c) => (c.vars.REDIRECT_HOSTS += ",old-inventory.cimelia.pl"),
      "REDIRECT_HOSTS old-inventory.cimelia.pl is neither a custom domain nor cimelia-inventory.design4pro.workers.dev",
    ],
    [
      "AUTH_EXTRA_ORIGINS left at its Deploy A value",
      (c) => (c.vars.AUTH_EXTRA_ORIGINS = "https://studio.cimelia.pl"),
      "AUTH_EXTRA_ORIGINS is not empty",
    ],
    [
      "BETTER_AUTH_URL left at its Deploy A value (inventory is then both main host and redirected)",
      (c) => (c.vars.BETTER_AUTH_URL = "https://inventory.cimelia.pl"),
      "main host inventory.cimelia.pl is in REDIRECT_HOSTS",
    ],
    [
      "BETTER_AUTH_URL on a host with no custom-domain route",
      (c) => (c.vars.BETTER_AUTH_URL = "https://app.cimelia.pl"),
      "main host app.cimelia.pl is not a custom domain",
    ],
  ])("catches %s", (_name, change, problem) => {
    expect(deployBProblems(mutated(change))).toContain(problem);
  });
});

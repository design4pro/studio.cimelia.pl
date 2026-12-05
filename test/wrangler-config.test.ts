/**
 * The shipped wrangler.jsonc (plan docs/plans/studio-domain-switch.md §3.5). The other tests run with the
 * test hosts from vitest.config.ts, so this is the one check that the real `vars` parse: a bad value would
 * make every request fail in production (fail closed). Read with Vite `?raw`; workerd has no file access.
 */
import { describe, expect, it } from "vitest";
import raw from "../wrangler.jsonc?raw";
import e2eRaw from "../e2e/wrangler.e2e.jsonc?raw";
import { parseAppEnv } from "~/server/app-env";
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

type Vars = {
  BETTER_AUTH_URL: string;
  AUTH_EXTRA_ORIGINS?: string;
  REDIRECT_HOSTS?: string;
  APP_ENV?: string;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
};
type D1 = { binding: string; database_name: string; database_id: string; migrations_dir?: string };
type R2 = { binding: string; bucket_name: string };
/** One deploy target: the top level, `env.production` or `env.staging` (plan docs/plans/studio-staging.md §3.3). */
type Target = {
  name?: string;
  vars: Vars;
  secrets?: { required?: string[] };
  d1_databases?: D1[];
  r2_buckets?: R2[];
  preview_urls?: boolean;
  workers_dev?: boolean;
  routes: { pattern: string; custom_domain?: boolean }[];
};
type WranglerConfig = Target & { name: string; env?: Record<string, Target> };

const config = JSON.parse(stripJsonComments(raw)) as WranglerConfig;

/** The account's workers.dev subdomain (Cloudflare dashboard → Workers → Subdomain). Not in wrangler.jsonc. */
const WORKERS_DEV_SUFFIX = ".design4pro.workers.dev";

/**
 * Deploy B rules (plan docs/plans/studio-domain-switch.md §3.6, §8 Q2), as a list of broken rules so the
 * tests below can show each rule firing on a config mutated in memory. Empty list = the config is a valid B.
 * The comma list is split here on purpose, not through parseHostConfig: that function throws on some of
 * these breaks (main host in REDIRECT_HOSTS), and the point is to name the broken rule.
 */
function deployBProblems(c: Target & { name: string }): string[] {
  const split = (v: string | undefined) =>
    (v ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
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

// ── Staging (plan docs/plans/studio-staging.md §3.3, acceptance A1 and A2, test T1) ─────────────────────────────

const STAGING_HOST = "preview-studio.cimelia.pl";
const PRODUCTION_HOSTS = ["studio.cimelia.pl", "inventory.cimelia.pl"];
/** The keys on which env.production must deep-equal the top level (§3.3). */
const TARGET_KEYS = ["name", "vars", "secrets", "d1_databases", "r2_buckets", "routes", "workers_dev", "preview_urls"] as const;
/** §3.3: `<team>.cloudflareaccess.com` only; the local stub's 127.0.0.1:<port> is never allowed in wrangler.jsonc. */
const TEAM_DOMAIN = /^[a-z0-9-]+\.cloudflareaccess\.com$/;
/** The AUD tag: non-empty, no whitespace (the same rule as parseAppEnv in app/server/app-env.ts). */
const AUD_TAG = /^\S+$/;

const split = (v: string | undefined) =>
  (v ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
const bindingNames = (t: Target | undefined) =>
  [...(t?.d1_databases ?? []).map((d) => d.binding), ...(t?.r2_buckets ?? []).map((r) => r.binding)].sort();
const accessVars = (t: Target | undefined) => Object.keys(t?.vars ?? {}).filter((k) => k.startsWith("ACCESS_"));
/** Order-independent deep equality for plain JSON values. */
const same = (a: unknown, b: unknown) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object") {
    return Object.fromEntries(
      Object.entries(v)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, x]) => [k, sortKeys(x)]),
    );
  }
  return v;
}

/** Rules shared by both targets: the `env` key set, and no staging host trusted or redirected by production. */
function sharedProblems(c: WranglerConfig): string[] {
  const problems: string[] = [];
  const keys = Object.keys(c.env ?? {}).sort();
  if (!same(keys, ["production", "staging"])) problems.push(`env keys are ${JSON.stringify(keys)}, not ["production","staging"]`);
  for (const [label, t] of [
    ["top level", c],
    ["env.production", c.env?.production],
  ] as const) {
    if (!t) continue;
    const trusted = split(t.vars.AUTH_EXTRA_ORIGINS).map((o) => {
      try {
        return new URL(o).hostname;
      } catch {
        return o;
      }
    });
    if (trusted.includes(STAGING_HOST)) problems.push(`${label} AUTH_EXTRA_ORIGINS names the staging host`);
    if (split(t.vars.REDIRECT_HOSTS).includes(STAGING_HOST)) problems.push(`${label} REDIRECT_HOSTS names the staging host`);
  }
  return problems;
}

/** §3.3 rules for env.staging, as a list of broken rules (empty = valid). */
function stagingProblems(c: WranglerConfig): string[] {
  const s = c.env?.staging;
  if (!s) return ["env.staging is missing"];
  const prod = c.env?.production ?? c;
  const problems: string[] = [...sharedProblems(c)];
  if ("name" in s) problems.push("env.staging sets name");
  if (!same(s.routes, [{ pattern: STAGING_HOST, custom_domain: true }])) {
    problems.push(`env.staging routes are not exactly ${STAGING_HOST} as a custom domain`);
  }
  if (s.workers_dev !== false) problems.push("env.staging workers_dev is not false");
  if (s.preview_urls !== false) problems.push("env.staging preview_urls is not false");
  const prodIds = (prod.d1_databases ?? []).flatMap((d) => [d.database_id, d.database_name]);
  if ((s.d1_databases ?? []).some((d) => prodIds.includes(d.database_id) || prodIds.includes(d.database_name))) {
    problems.push("env.staging reuses a production D1");
  }
  const prodBuckets = (prod.r2_buckets ?? []).map((r) => r.bucket_name);
  if ((s.r2_buckets ?? []).some((r) => prodBuckets.includes(r.bucket_name))) problems.push("env.staging reuses a production bucket");
  if (!s.secrets?.required?.includes("BETTER_AUTH_SECRET")) problems.push("env.staging secrets.required lacks BETTER_AUTH_SECRET");
  if (s.vars.APP_ENV !== "staging") problems.push(`env.staging APP_ENV is ${JSON.stringify(s.vars.APP_ENV)}, not "staging"`);
  if (!same(bindingNames(s), bindingNames(prod))) {
    problems.push(`binding names differ: staging ${bindingNames(s)} vs production ${bindingNames(prod)}`);
  }
  if (!TEAM_DOMAIN.test(s.vars.ACCESS_TEAM_DOMAIN ?? "")) {
    problems.push(`env.staging ACCESS_TEAM_DOMAIN ${JSON.stringify(s.vars.ACCESS_TEAM_DOMAIN)} is not <team>.cloudflareaccess.com`);
  }
  if (!AUD_TAG.test(s.vars.ACCESS_AUD ?? "")) problems.push("env.staging ACCESS_AUD is empty or holds whitespace");
  try {
    const hosts = parseHostConfig(s.vars);
    if (new URL(hosts.canonicalOrigin).hostname !== STAGING_HOST)
      problems.push(`env.staging BETTER_AUTH_URL is not https://${STAGING_HOST}`);
    for (const host of [...hosts.redirectHosts, ...hosts.extraTrustedOrigins.map((o) => new URL(o).hostname)]) {
      if (PRODUCTION_HOSTS.includes(host)) problems.push(`env.staging host vars name production host ${host}`);
    }
  } catch (e) {
    problems.push(`env.staging vars fail parseHostConfig: ${(e as Error).message}`);
  }
  try {
    const appEnv = parseAppEnv(s.vars);
    if (appEnv.kind !== "staging") problems.push(`env.staging parseAppEnv kind is ${appEnv.kind}`);
  } catch (e) {
    problems.push(`env.staging vars fail parseAppEnv: ${(e as Error).message}`);
  }
  return problems;
}

/** §3.3 rules for env.production: it deep-equals the top level, is named cimelia-inventory, has no ACCESS_* vars. */
function productionEnvProblems(c: WranglerConfig): string[] {
  const p = c.env?.production;
  if (!p) return ["env.production is missing"];
  const problems: string[] = [...sharedProblems(c)];
  if (p.name !== "cimelia-inventory") problems.push(`env.production name is ${JSON.stringify(p.name)}, not "cimelia-inventory"`);
  for (const key of TARGET_KEYS) {
    if (!same(p[key], c[key])) problems.push(`env.production ${key} differs from the top level`);
  }
  for (const [label, t] of [
    ["top level", c],
    ["env.production", p],
  ] as const) {
    if (t.vars.APP_ENV !== "production") problems.push(`${label} APP_ENV is ${JSON.stringify(t.vars.APP_ENV)}, not "production"`);
    if (accessVars(t).length) problems.push(`${label} has ACCESS_* vars: ${accessVars(t).join(", ")}`);
  }
  return problems;
}

describe("T1 wrangler.jsonc env.staging and env.production as shipped (A1, A2)", () => {
  it("env.staging breaks no §3.3 rule", () => {
    expect(stagingProblems(config)).toEqual([]);
  });

  it("env.production breaks no §3.3 rule", () => {
    expect(productionEnvProblems(config)).toEqual([]);
  });

  it("Deploy B rules pass on the top level and on env.production", () => {
    expect(deployBProblems(config)).toEqual([]);
    const prod = config.env!.production;
    expect(deployBProblems({ ...prod, name: prod.name! })).toEqual([]);
  });

  it("the top level is still the production Worker (APP_ENV production, no ACCESS_* vars)", () => {
    expect(config.name).toBe("cimelia-inventory");
    expect(config.vars.APP_ENV).toBe("production");
    expect(accessVars(config)).toEqual([]);
    expect(parseAppEnv(config.vars)).toEqual({ kind: "production" });
  });
});

describe("T1 stagingProblems catches each broken rule (mutation proof)", () => {
  const prod = () => config.env!.production;
  const notTeam = (v: string | undefined) => `env.staging ACCESS_TEAM_DOMAIN ${JSON.stringify(v)} is not <team>.cloudflareaccess.com`;
  const routesRule = `env.staging routes are not exactly ${STAGING_HOST} as a custom domain`;
  it.each<[string, (c: WranglerConfig) => void, string]>([
    [
      "the route set to studio.cimelia.pl",
      (c) => (c.env!.staging.routes = [{ pattern: "studio.cimelia.pl", custom_domain: true }]),
      routesRule,
    ],
    ["an extra route", (c) => c.env!.staging.routes.push({ pattern: "preview2-studio.cimelia.pl", custom_domain: true }), routesRule],
    // Near miss: the right host as a zone route, not a custom domain.
    ["the staging host as a plain route", (c) => (c.env!.staging.routes = [{ pattern: STAGING_HOST }]), routesRule],
    ["workers_dev true", (c) => (c.env!.staging.workers_dev = true), "env.staging workers_dev is not false"],
    [
      "workers_dev missing (it would inherit the top level's true)",
      (c) => delete c.env!.staging.workers_dev,
      "env.staging workers_dev is not false",
    ],
    ["preview_urls missing", (c) => delete c.env!.staging.preview_urls, "env.staging preview_urls is not false"],
    [
      "the production D1 id reused",
      (c) => (c.env!.staging.d1_databases![0].database_id = prod().d1_databases![0].database_id),
      "env.staging reuses a production D1",
    ],
    [
      "the production D1 name reused",
      (c) => (c.env!.staging.d1_databases![0].database_name = "cimelia-inventory"),
      "env.staging reuses a production D1",
    ],
    [
      "the production bucket reused",
      (c) => (c.env!.staging.r2_buckets![0].bucket_name = "cimelia-inventory-images"),
      "env.staging reuses a production bucket",
    ],
    ["secrets missing", (c) => delete c.env!.staging.secrets, "env.staging secrets.required lacks BETTER_AUTH_SECRET"],
    ['APP_ENV "Staging"', (c) => (c.env!.staging.vars.APP_ENV = "Staging"), 'env.staging APP_ENV is "Staging", not "staging"'],
    [
      "a binding renamed",
      (c) => (c.env!.staging.r2_buckets![0].binding = "IMAGE"),
      "binding names differ: staging DB,IMAGE vs production DB,IMAGES",
    ],
    ["name set", (c) => (c.env!.staging.name = "cimelia-inventory"), "env.staging sets name"],
    ["ACCESS_TEAM_DOMAIN missing", (c) => delete c.env!.staging.vars.ACCESS_TEAM_DOMAIN, notTeam(undefined)],
    [
      "ACCESS_TEAM_DOMAIN the local stub 127.0.0.1:8787",
      (c) => (c.env!.staging.vars.ACCESS_TEAM_DOMAIN = "127.0.0.1:8787"),
      notTeam("127.0.0.1:8787"),
    ],
    [
      "ACCESS_TEAM_DOMAIN evil.example.com",
      (c) => (c.env!.staging.vars.ACCESS_TEAM_DOMAIN = "evil.example.com"),
      notTeam("evil.example.com"),
    ],
    // Near misses: look-alikes of the Access domain.
    [
      "ACCESS_TEAM_DOMAIN with a scheme",
      (c) => (c.env!.staging.vars.ACCESS_TEAM_DOMAIN = "https://design4pro.cloudflareaccess.com"),
      notTeam("https://design4pro.cloudflareaccess.com"),
    ],
    [
      "ACCESS_TEAM_DOMAIN on a look-alike suffix",
      (c) => (c.env!.staging.vars.ACCESS_TEAM_DOMAIN = "design4pro.cloudflareaccess.com.evil.test"),
      notTeam("design4pro.cloudflareaccess.com.evil.test"),
    ],
    [
      "ACCESS_TEAM_DOMAIN with a nested label",
      (c) => (c.env!.staging.vars.ACCESS_TEAM_DOMAIN = "a.b.cloudflareaccess.com"),
      notTeam("a.b.cloudflareaccess.com"),
    ],
    [
      "ACCESS_TEAM_DOMAIN in upper case",
      (c) => (c.env!.staging.vars.ACCESS_TEAM_DOMAIN = "Design4pro.cloudflareaccess.com"),
      notTeam("Design4pro.cloudflareaccess.com"),
    ],
    ["ACCESS_AUD empty", (c) => (c.env!.staging.vars.ACCESS_AUD = ""), "env.staging ACCESS_AUD is empty or holds whitespace"],
    ["ACCESS_AUD blank", (c) => (c.env!.staging.vars.ACCESS_AUD = "  "), "env.staging ACCESS_AUD is empty or holds whitespace"],
    [
      "ACCESS_AUD with a trailing space",
      (c) => (c.env!.staging.vars.ACCESS_AUD += " "),
      "env.staging ACCESS_AUD is empty or holds whitespace",
    ],
    ["ACCESS_AUD missing", (c) => delete c.env!.staging.vars.ACCESS_AUD, "env.staging ACCESS_AUD is empty or holds whitespace"],
    [
      "BETTER_AUTH_URL on the production host",
      (c) => (c.env!.staging.vars.BETTER_AUTH_URL = "https://studio.cimelia.pl"),
      `env.staging BETTER_AUTH_URL is not https://${STAGING_HOST}`,
    ],
    [
      "REDIRECT_HOSTS naming a production host",
      (c) => (c.env!.staging.vars.REDIRECT_HOSTS = "inventory.cimelia.pl"),
      "env.staging host vars name production host inventory.cimelia.pl",
    ],
    ["env.staging missing", (c) => delete c.env!.staging, "env.staging is missing"],
  ])("catches %s", (_name, change, problem) => {
    expect(stagingProblems(mutated(change))).toContain(problem);
  });
});

describe("T1 productionEnvProblems catches each broken rule (mutation proof)", () => {
  it.each<[string, (c: WranglerConfig) => void, string]>([
    ["env.production missing", (c) => delete c.env!.production, "env.production is missing"],
    [
      "its name missing (it would deploy as cimelia-inventory-production)",
      (c) => delete c.env!.production.name,
      'env.production name is undefined, not "cimelia-inventory"',
    ],
    [
      "its D1 id differs",
      (c) => (c.env!.production.d1_databases![0].database_id = "00000000-0000-4000-8000-000000000000"),
      "env.production d1_databases differs from the top level",
    ],
    ["a route missing", (c) => c.env!.production.routes.pop(), "env.production routes differs from the top level"],
    [
      "its REDIRECT_HOSTS differs",
      (c) => (c.env!.production.vars.REDIRECT_HOSTS = "inventory.cimelia.pl"),
      "env.production vars differs from the top level",
    ],
    ['its APP_ENV "staging"', (c) => (c.env!.production.vars.APP_ENV = "staging"), 'env.production APP_ENV is "staging", not "production"'],
    ['the top-level APP_ENV "staging"', (c) => (c.vars.APP_ENV = "staging"), 'top level APP_ENV is "staging", not "production"'],
    ["the top-level APP_ENV missing", (c) => delete c.vars.APP_ENV, 'top level APP_ENV is undefined, not "production"'],
    ["its workers_dev false", (c) => (c.env!.production.workers_dev = false), "env.production workers_dev differs from the top level"],
    [
      "its bucket differs",
      (c) => (c.env!.production.r2_buckets![0].bucket_name = "cimelia-studio-staging-images"),
      "env.production r2_buckets differs from the top level",
    ],
    ["its secrets missing", (c) => delete c.env!.production.secrets, "env.production secrets differs from the top level"],
    ["its preview_urls missing", (c) => delete c.env!.production.preview_urls, "env.production preview_urls differs from the top level"],
    ["an ACCESS_* var in env.production", (c) => (c.env!.production.vars.ACCESS_AUD = "x"), "env.production has ACCESS_* vars: ACCESS_AUD"],
    [
      "an ACCESS_* var at the top level",
      (c) => (c.vars.ACCESS_TEAM_DOMAIN = "design4pro.cloudflareaccess.com"),
      "top level has ACCESS_* vars: ACCESS_TEAM_DOMAIN",
    ],
  ])("catches %s", (_name, change, problem) => {
    expect(productionEnvProblems(mutated(change))).toContain(problem);
  });

  it("the env.production name check survives deep-equal (top level and env both renamed)", () => {
    const c = mutated((x) => {
      x.name = "cimelia-inventory-production";
      x.env!.production.name = "cimelia-inventory-production";
    });
    expect(productionEnvProblems(c)).toContain('env.production name is "cimelia-inventory-production", not "cimelia-inventory"');
  });
});

describe("T1 shared rules catch each broken rule (mutation proof)", () => {
  it.each<[string, (c: WranglerConfig) => void, string]>([
    [
      "the staging host in production AUTH_EXTRA_ORIGINS",
      (c) => (c.vars.AUTH_EXTRA_ORIGINS = `https://${STAGING_HOST}`),
      "top level AUTH_EXTRA_ORIGINS names the staging host",
    ],
    [
      "the staging host in env.production AUTH_EXTRA_ORIGINS",
      (c) => (c.env!.production.vars.AUTH_EXTRA_ORIGINS = `https://${STAGING_HOST}`),
      "env.production AUTH_EXTRA_ORIGINS names the staging host",
    ],
    [
      "the staging host in production REDIRECT_HOSTS",
      (c) => (c.vars.REDIRECT_HOSTS += `,${STAGING_HOST}`),
      "top level REDIRECT_HOSTS names the staging host",
    ],
    [
      "the staging host in env.production REDIRECT_HOSTS",
      (c) => (c.env!.production.vars.REDIRECT_HOSTS += `,${STAGING_HOST}`),
      "env.production REDIRECT_HOSTS names the staging host",
    ],
    [
      "a third env key",
      (c) => (c.env!.preview = structuredClone(c.env!.staging)),
      'env keys are ["preview","production","staging"], not ["production","staging"]',
    ],
  ])("catches %s (both checks report it)", (_name, change, problem) => {
    const c = mutated(change);
    expect(stagingProblems(c)).toContain(problem);
    expect(productionEnvProblems(c)).toContain(problem);
  });

  it("near miss: a host that only contains the staging name is not flagged", () => {
    const c = mutated((x) => (x.vars.REDIRECT_HOSTS += ",old-preview-studio.cimelia.pl"));
    expect(sharedProblems(c)).toEqual([]);
  });
});

describe("e2e/wrangler.e2e.jsonc mirrors the top level of wrangler.jsonc", () => {
  type Cfg = {
    vars: Record<string, string>;
    d1_databases: { binding: string }[];
    r2_buckets: { binding: string }[];
    secrets?: { required: string[] };
  };
  const prod = JSON.parse(stripJsonComments(raw)) as Cfg;
  const e2e = JSON.parse(stripJsonComments(e2eRaw)) as Cfg;

  it("has the same var names", () => {
    expect(Object.keys(e2e.vars).sort()).toEqual(Object.keys(prod.vars).sort());
  });
  it("has the same D1 and R2 binding names", () => {
    expect(e2e.d1_databases.map((b) => b.binding).sort()).toEqual(prod.d1_databases.map((b) => b.binding).sort());
    expect(e2e.r2_buckets.map((b) => b.binding).sort()).toEqual(prod.r2_buckets.map((b) => b.binding).sort());
  });
  it("requires the same secrets", () => {
    expect([...(e2e.secrets?.required ?? [])].sort()).toEqual([...(prod.secrets?.required ?? [])].sort());
  });
});

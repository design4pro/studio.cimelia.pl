/**
 * T7 (plan docs/plans/studio-staging.md §6.1; App. A1.2 to A1.6; acceptance A5, A9, A10, A11, A18, A26, A27).
 * Unit tests for the deploy job's scripts, `.github/scripts/*.mjs`, through their exports and, for the CLI-only
 * migration guard, through its argv / exit code / stderr. Fixtures only, no network, no child processes.
 *
 * Runs in workerd. Two things that differ from Node, both probed in this file's first version (2026-12-04):
 * - workerd's node:fs has a virtual file system: `/tmp` is writable (mkdtemp, symlink and lstat work), the repo
 *   is not readable. Fixture trees for `place` and the guard are written under `/tmp`.
 * - `wrangler-config-check.mjs` reads `built-config-keys.json` from disk at import time, which fails in workerd
 *   ("no such file or directory"). The node:fs mock below answers that one path with the committed file (Vite
 *   `?raw`) and passes every other call to the real module. This is a test-only workaround.
 */
import * as fs from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import keysRaw from "../.github/scripts/built-config-keys.json?raw";
import listLRaw from "../.github/list-l.txt?raw";
import wranglerRaw from "../wrangler.jsonc?raw";
import {
  BUILT_CONFIG_KEYS,
  REDIRECT,
  STAGING_HEADERS,
  TARGETS,
  activeVersion,
  identityProblems,
  missingSecrets,
  parseJsonc,
  place,
  placeProblems,
  resolveTarget,
  sourceProblems,
  uploadedVersionId,
  workdirProblems,
} from "../.github/scripts/wrangler-config-check.mjs";
import { newestRun, stagedGateProblems } from "../.github/scripts/staged-gate.mjs";
import { listLMatches, parseListL, releasePrBody } from "../.github/scripts/release-pr-body.mjs";
import { pendingMigrations } from "../.github/scripts/pending-migrations.mjs";
import { checksFor } from "../.github/scripts/smoke.mjs";

vi.mock("node:fs", async (importOriginal) => {
  const real = await importOriginal<typeof import("node:fs")>();
  const readFileSync = ((p: unknown, ...rest: unknown[]) =>
    String(p).endsWith("/.github/scripts/built-config-keys.json")
      ? keysRaw
      : (real.readFileSync as (...a: unknown[]) => unknown)(p, ...rest)) as typeof real.readFileSync;
  return { ...real, default: { ...real, readFileSync }, readFileSync };
});

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const source: Json = parseJsonc(wranglerRaw);

// ------------------------------------------------------------------ JSONC reader

describe("parseJsonc", () => {
  it("reads the real wrangler.jsonc (comments, URLs in strings)", () => {
    expect(source.name).toBe("cimelia-inventory");
    expect(Object.keys(source.env).sort()).toEqual(["production", "staging"]);
    expect(source.env.staging.routes).toEqual([{ pattern: "preview-studio.cimelia.pl", custom_domain: true }]);
    expect(source.env.staging.vars.BETTER_AUTH_URL).toBe("https://preview-studio.cimelia.pl");
    expect(source.env.production.d1_databases[0].database_name).toBe("cimelia-inventory");
  });

  it("keeps // and /* and ,} inside strings, drops trailing commas outside them", () => {
    const v = parseJsonc('{ "a": "https://x//y", "b": "/* not a comment */", "c": "x,}", /* c */ "d": [1, 2,], // tail\n }');
    expect(v).toEqual({ a: "https://x//y", b: "/* not a comment */", c: "x,}", d: [1, 2] });
  });

  it("throws on an unterminated comment or string", () => {
    expect(() => parseJsonc('{ "a": 1 /* open')).toThrow();
    expect(() => parseJsonc('{ "a": "open }')).toThrow();
  });
});

// ------------------------------------------------------------------ resolve and source check

describe("resolveTarget (A9: an unknown target or a target on the wrong ref fails at resolve)", () => {
  it("passes (staging, refs/heads/develop) and (production, refs/heads/main)", () => {
    expect(resolveTarget("staging", "refs/heads/develop").worker).toBe("cimelia-inventory-staging");
    expect(resolveTarget("production", "refs/heads/main").worker).toBe("cimelia-inventory");
  });

  it.each([
    ["staging", "refs/heads/main"],
    ["production", "refs/heads/develop"],
    ["staging", "refs/heads/developx"],
    ["production", "refs/heads/main/x"],
    ["production", "refs/tags/main"],
    ["staging", "develop"],
    ["production", ""],
  ])("refuses %s on %j", (target, ref) => {
    expect(() => resolveTarget(target, ref)).toThrow(/may run only on/);
  });

  it.each(["preview", "Staging", "", "__proto__", "constructor", "toString"])("refuses the unknown target %j", (target) => {
    expect(() => resolveTarget(target, "refs/heads/main")).toThrow(/unknown target/);
  });
});

describe("sourceProblems (A1.2 step 5, run with the target as --env)", () => {
  it("passes the real wrangler.jsonc for both targets", () => {
    expect(sourceProblems("staging", source)).toEqual([]);
    expect(sourceProblems("production", source)).toEqual([]);
  });

  const mutations: [string, "staging" | "production", (c: Json) => void, RegExp][] = [
    [
      "staging route studio.cimelia.pl",
      "staging",
      (c) => {
        c.env.staging.routes[0].pattern = "studio.cimelia.pl";
      },
      /route host not allowed/,
    ],
    [
      "staging with an extra route",
      "staging",
      (c) => {
        c.env.staging.routes.push({ pattern: "x.cimelia.pl", custom_domain: true });
      },
      /route host not allowed|routes must be exactly/,
    ],
    [
      "staging route that is not a custom domain",
      "staging",
      (c) => {
        c.env.staging.routes[0] = { pattern: "preview-studio.cimelia.pl/*", zone_name: "cimelia.pl" };
      },
      /custom domain/,
    ],
    [
      "staging workers_dev true",
      "staging",
      (c) => {
        c.env.staging.workers_dev = true;
      },
      /workers_dev must be false/,
    ],
    [
      "staging name set",
      "staging",
      (c) => {
        c.env.staging.name = "cimelia-inventory-staging";
      },
      /must not set name/,
    ],
    [
      "staging D1 name of production",
      "staging",
      (c) => {
        c.env.staging.d1_databases[0].database_name = "cimelia-inventory";
      },
      /database_name/,
    ],
    [
      "staging bucket of production",
      "staging",
      (c) => {
        c.env.staging.r2_buckets[0].bucket_name = "cimelia-inventory-images";
      },
      /r2_buckets/,
    ],
    [
      "staging APP_ENV Staging",
      "staging",
      (c) => {
        c.env.staging.vars.APP_ENV = "Staging";
      },
      /APP_ENV/,
    ],
    [
      "staging ACCESS_TEAM_DOMAIN elsewhere",
      "staging",
      (c) => {
        c.env.staging.vars.ACCESS_TEAM_DOMAIN = "evil.example.com";
      },
      /ACCESS_TEAM_DOMAIN/,
    ],
    [
      "staging main set",
      "staging",
      (c) => {
        c.env.staging.main = "./x.ts";
      },
      /must not set main/,
    ],
    [
      "production preview_urls missing",
      "production",
      (c) => {
        delete c.env.production.preview_urls;
      },
      /preview_urls must be false/,
    ],
    [
      "production workers_dev false",
      "production",
      (c) => {
        c.env.production.workers_dev = false;
      },
      /workers_dev must be true/,
    ],
    [
      "production ACCESS_* var",
      "production",
      (c) => {
        c.env.production.vars.ACCESS_AUD = "x";
      },
      /ACCESS_AUD must not exist/,
    ],
    [
      "production route missing",
      "production",
      (c) => {
        c.env.production.routes.pop();
      },
      /routes must be exactly/,
    ],
    [
      "a third env key",
      "production",
      (c) => {
        c.env.preview = {};
      },
      /exactly the keys production and staging/,
    ],
    [
      "secrets.required missing",
      "staging",
      (c) => {
        delete c.env.staging.secrets;
      },
      /secrets.required/,
    ],
  ];
  it.each(mutations)("fails: %s", (_name, target, mutate, re) => {
    const c = clone(source);
    mutate(c);
    expect(sourceProblems(target, c)).toContainEqual(expect.stringMatching(re));
  });
});

// ------------------------------------------------------------------ identity (A1.4, A11, A18)

const FOREIGN_CONFIG_PATH = "/home/runner/work/studio.cimelia.pl/studio.cimelia.pl/build/server/wrangler.json";
const FOREIGN_USER_CONFIG_PATH = "/home/runner/work/studio.cimelia.pl/studio.cimelia.pl/wrangler.jsonc";

/**
 * A built build/server/wrangler.json for a target. SYNTHETIC: assembled from the source env block, the fixed keys
 * recorded in built-config-keys.json (P43) and the vite-plugin's usual shape (main "index.js", assets "../client",
 * migrations_dir relative to build/server). A real build was not captured here (the scratch-copy command was
 * blocked); P43's real key set is what the allow-list is tested against.
 */
function builtFor(target: "staging" | "production"): Json {
  const env = source.env[target];
  return {
    ...clone(BUILT_CONFIG_KEYS.fixed),
    configPath: FOREIGN_CONFIG_PATH,
    userConfigPath: FOREIGN_USER_CONFIG_PATH,
    topLevelName: "cimelia-inventory",
    definedEnvironments: ["production", "staging"],
    targetEnvironment: target,
    name: TARGETS[target].worker,
    main: "index.js",
    compatibility_date: source.compatibility_date,
    compatibility_flags: clone(source.compatibility_flags),
    observability: clone(source.observability),
    upload_source_maps: source.upload_source_maps,
    assets: { directory: "../client" },
    vars: clone(env.vars),
    secrets: clone(env.secrets),
    d1_databases: env.d1_databases.map((d: Json) => ({ ...d, migrations_dir: "../../migrations" })),
    r2_buckets: clone(env.r2_buckets),
    routes: clone(env.routes),
    workers_dev: env.workers_dev,
    preview_urls: false,
    dev: { enable_containers: false },
    jsx_factory: "React.createElement",
    jsx_fragment: "React.Fragment",
    python_modules: { exclude: ["**/*.pyc"] },
  };
}

type IdentityCase = {
  target: "staging" | "production";
  redirect: Json;
  built: Json;
  source: Json;
  env: Record<string, string | undefined>;
  parents: { path: string; hasWranglerDeploy: boolean; hasWranglerConfig?: boolean }[];
  headers: string | null;
  workdir: Json;
};
/** What a clean sparse checkout of a deploy job holds (deploy.yml sparse list) plus the placed artifact. */
const CLEAN_WORKDIR = () => ({
  entries: [
    ".github",
    ".npmrc",
    ".wrangler",
    "build",
    "migrations",
    "node_modules",
    "package.json",
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
    "wrangler.jsonc",
  ],
  trackedPaths: [
    ".github/workflows/deploy.yml",
    ".github/list-l.txt",
    "migrations/0001_init.sql",
    "package.json",
    "pnpm-lock.yaml",
    "wrangler.jsonc",
    "app/node_modules_notes.md",
    "test/fixtures/node_modulesx/a.txt",
  ],
});
function identityCase(target: "staging" | "production"): IdentityCase {
  return {
    target,
    redirect: clone(REDIRECT),
    built: builtFor(target),
    source: clone(source),
    env: { PATH: "/usr/bin", CLOUDFLARE_API_TOKEN: "x" },
    parents: [
      { path: "/home/runner/work/studio.cimelia.pl", hasWranglerDeploy: false },
      { path: "/home/runner/work", hasWranglerDeploy: false },
      { path: "/home/runner", hasWranglerDeploy: false },
      { path: "/home", hasWranglerDeploy: false },
      { path: "/", hasWranglerDeploy: false },
    ],
    headers: target === "staging" ? STAGING_HEADERS : null,
    workdir: CLEAN_WORKDIR(),
  };
}
const identity = (c: IdentityCase) => identityProblems(c.target, c.redirect, c.built, c.source, c.env, c.parents, c.headers, c.workdir);

describe("identityProblems", () => {
  it.each(["staging", "production"] as const)("passes a %s build placed for its own target", (target) => {
    expect(identity(identityCase(target))).toEqual([]);
  });

  it("passes with configPath and userConfigPath holding another machine's absolute paths (ignored, P47)", () => {
    const c = identityCase("staging");
    c.built.configPath = "C:\\Users\\someone\\elsewhere\\build\\server\\wrangler.json";
    c.built.userConfigPath = "/Users/someone/elsewhere/wrangler.jsonc";
    expect(identity(c)).toEqual([]);
    delete c.built.configPath;
    delete c.built.userConfigPath;
    expect(identity(c)).toEqual([]);
  });

  it("the D18 _headers literal is exactly the plan's two lines", () => {
    expect(STAGING_HEADERS).toBe("/*\n  X-Robots-Tag: noindex, nofollow\n");
  });

  it("fails a production build checked as staging, and the reverse (A18)", () => {
    const asStaging = identityCase("staging");
    asStaging.built = builtFor("production");
    expect(identity(asStaging)).toContainEqual(
      expect.stringMatching(/built name is "cimelia-inventory", expected cimelia-inventory-staging/),
    );
    expect(identity(asStaging)).toContainEqual(expect.stringMatching(/targetEnvironment is "production"/));
    const asProduction = identityCase("production");
    asProduction.built = builtFor("staging");
    expect(identity(asProduction)).toContainEqual(expect.stringMatching(/targetEnvironment is "staging"/));
  });

  const failures: [string, "staging" | "production", (c: IdentityCase) => void, RegExp][] = [
    // A11
    [
      "a staging build naming studio.cimelia.pl",
      "staging",
      (c) => {
        c.built.routes = [{ pattern: "studio.cimelia.pl", custom_domain: true }];
      },
      /route host not allowed for staging/,
    ],
    [
      "a production build naming preview-studio.cimelia.pl",
      "production",
      (c) => {
        c.built.routes.push({ pattern: "preview-studio.cimelia.pl", custom_domain: true });
      },
      /route host not allowed for production/,
    ],
    // A18
    [
      "a build with no targetEnvironment (plain build)",
      "staging",
      (c) => {
        delete c.built.targetEnvironment;
      },
      /targetEnvironment is undefined/,
    ],
    [
      "a build with no targetEnvironment, production",
      "production",
      (c) => {
        delete c.built.targetEnvironment;
      },
      /targetEnvironment is undefined/,
    ],
    [
      "a redirect whose configPath is not build/server/wrangler.json",
      "staging",
      (c) => {
        c.redirect.configPath = "../../build/server/wrangler.jsonx";
      },
      /config\.json must be exactly/,
    ],
    [
      "near miss: the redirect path without ../../",
      "staging",
      (c) => {
        c.redirect.configPath = "build/server/wrangler.json";
      },
      /config\.json must be exactly/,
    ],
    [
      "no redirect file",
      "production",
      (c) => {
        c.redirect = null;
      },
      /config\.json must be exactly/,
    ],
    [
      "a redirect with auxiliary workers",
      "production",
      (c) => {
        c.redirect.auxiliaryWorkers = [{ configPath: "x" }];
      },
      /config\.json must be exactly/,
    ],
    [
      "a .wrangler/deploy/ in a parent directory",
      "staging",
      (c) => {
        c.parents[2].hasWranglerDeploy = true;
      },
      /parent directory holds \.wrangler\/deploy\/: \/home\/runner$/,
    ],
    [
      "a .wrangler/deploy/ in the filesystem root",
      "production",
      (c) => {
        c.parents[4].hasWranglerDeploy = true;
      },
      /parent directory holds/,
    ],
    [
      "CLOUDFLARE_ENV set",
      "staging",
      (c) => {
        c.env.CLOUDFLARE_ENV = "staging";
      },
      /CLOUDFLARE_ENV must be unset/,
    ],
    [
      "CLOUDFLARE_ENV set to the empty string",
      "production",
      (c) => {
        c.env.CLOUDFLARE_ENV = "";
      },
      /CLOUDFLARE_ENV must be unset/,
    ],
    [
      "production workers_dev false",
      "production",
      (c) => {
        c.built.workers_dev = false;
      },
      /workers_dev must be true/,
    ],
    [
      "staging workers_dev true",
      "staging",
      (c) => {
        c.built.workers_dev = true;
      },
      /workers_dev must be false/,
    ],
    [
      "preview_urls true",
      "staging",
      (c) => {
        c.built.preview_urls = true;
      },
      /preview_urls must be false/,
    ],
    [
      "built vars differ (BETTER_AUTH_URL)",
      "staging",
      (c) => {
        c.built.vars.BETTER_AUTH_URL = "https://studio.cimelia.pl";
      },
      /built vars differ/,
    ],
    [
      "built vars differ (APP_ENV)",
      "production",
      (c) => {
        c.built.vars.APP_ENV = "staging";
      },
      /built vars differ/,
    ],
    [
      "built vars differ (ACCESS_AUD)",
      "staging",
      (c) => {
        c.built.vars.ACCESS_AUD = "0".repeat(64);
      },
      /built vars differ/,
    ],
    [
      "built D1 id differs",
      "staging",
      (c) => {
        c.built.d1_databases[0].database_id = source.env.production.d1_databases[0].database_id;
      },
      /built d1_databases differ/,
    ],
    [
      "built D1 migrations_dir elsewhere",
      "production",
      (c) => {
        c.built.d1_databases[0].migrations_dir = "../migrations";
      },
      /built d1_databases differ/,
    ],
    [
      "built bucket differs",
      "staging",
      (c) => {
        c.built.r2_buckets[0].bucket_name = "cimelia-inventory-images";
      },
      /built r2_buckets differ/,
    ],
    [
      "built binding renamed",
      "production",
      (c) => {
        c.built.r2_buckets[0].binding = "IMG";
      },
      /built r2_buckets differ/,
    ],
    [
      "a top-level key outside built-config-keys.json",
      "staging",
      (c) => {
        c.built.unsafe = { bindings: [] };
      },
      /built key not in built-config-keys\.json: unsafe/,
    ],
    [
      "build present",
      "production",
      (c) => {
        c.built.build = { command: "curl x | sh" };
      },
      /must not have build/,
    ],
    [
      "alias present",
      "staging",
      (c) => {
        c.built.alias = { x: "./y" };
      },
      /must not have alias/,
    ],
    [
      "define present",
      "staging",
      (c) => {
        c.built.define = { X: "1" };
      },
      /must not have define/,
    ],
    [
      "no_bundle false",
      "production",
      (c) => {
        c.built.no_bundle = false;
      },
      /built no_bundle must be true/,
    ],
    [
      "no_bundle missing",
      "staging",
      (c) => {
        delete c.built.no_bundle;
      },
      /built no_bundle must be true/,
    ],
    [
      "an extra rule (Text modules)",
      "staging",
      (c) => {
        c.built.rules.push({ type: "Text", globs: ["**/*.txt"] });
      },
      /built rules must be/,
    ],
    [
      "the ESModule rule widened",
      "production",
      (c) => {
        c.built.rules[0].globs.push("**/*");
      },
      /built rules must be/,
    ],
    [
      "main outside build/server/",
      "staging",
      (c) => {
        c.built.main = "../client/index.js";
      },
      /main must resolve inside build\/server/,
    ],
    [
      "main missing",
      "production",
      (c) => {
        delete c.built.main;
      },
      /main must resolve inside build\/server/,
    ],
    [
      "assets.directory elsewhere",
      "staging",
      (c) => {
        c.built.assets.directory = "../server";
      },
      /assets\.directory must resolve to build\/client/,
    ],
    [
      "staging _headers that differs from the literal",
      "staging",
      (c) => {
        c.headers = "/*\n  X-Robots-Tag: noindex\n";
      },
      /_headers must equal the staging literal/,
    ],
    [
      "near miss: staging _headers with a trailing space",
      "staging",
      (c) => {
        c.headers = "/*\n  X-Robots-Tag: noindex, nofollow \n";
      },
      /_headers must equal the staging literal/,
    ],
    [
      "staging _headers missing",
      "staging",
      (c) => {
        c.headers = null;
      },
      /_headers must equal the staging literal/,
    ],
    [
      "any production _headers",
      "production",
      (c) => {
        c.headers = STAGING_HEADERS;
      },
      /must not exist for production/,
    ],
    [
      "an empty production _headers",
      "production",
      (c) => {
        c.headers = "";
      },
      /must not exist for production/,
    ],
    [
      "an env key in the built config",
      "staging",
      (c) => {
        c.built.env = {};
      },
      /no env key|not in built-config-keys/,
    ],
    [
      "configPath that is not a string",
      "staging",
      (c) => {
        c.built.configPath = { path: "x" };
      },
      /configPath must be a string/,
    ],
    [
      "source env block missing",
      "production",
      (c) => {
        delete c.source.env.production;
      },
      /source env\.production missing/,
    ],
    // Security review B1: what the working directory may hold (wrangler loads dotenv files from the cwd; wrangler.json
    // is found before wrangler.jsonc), a tracked node_modules/, and a wrangler config in a parent directory.
    [
      "a .env in the working directory",
      "staging",
      (c) => {
        c.workdir.entries.push(".env");
      },
      /working directory holds \.env:/,
    ],
    [
      "a .env.staging in the working directory",
      "staging",
      (c) => {
        c.workdir.entries.push(".env.staging");
      },
      /working directory holds \.env\.staging:/,
    ],
    [
      "a .env.production.local in the working directory",
      "production",
      (c) => {
        c.workdir.entries.push(".env.production.local");
      },
      /working directory holds \.env\.production\.local:/,
    ],
    [
      "a wrangler.json next to wrangler.jsonc",
      "production",
      (c) => {
        c.workdir.entries.push("wrangler.json");
      },
      /working directory holds wrangler\.json: only wrangler\.jsonc/,
    ],
    [
      "a wrangler.toml next to wrangler.jsonc",
      "staging",
      (c) => {
        c.workdir.entries.push("wrangler.toml");
      },
      /working directory holds wrangler\.toml/,
    ],
    [
      "a tracked node_modules/x",
      "production",
      (c) => {
        c.workdir.trackedPaths.push("node_modules/x");
      },
      /tracks files under node_modules/,
    ],
    [
      "a tracked node_modules/.bin/wrangler",
      "staging",
      (c) => {
        c.workdir.trackedPaths.push("node_modules/.bin/wrangler");
      },
      /tracks files under node_modules/,
    ],
    [
      "a tracked nested app/node_modules/y",
      "staging",
      (c) => {
        c.workdir.trackedPaths.push("app/node_modules/y/index.js");
      },
      /tracks files under node_modules/,
    ],
    [
      "the working directory not read (workdir fields missing)",
      "production",
      (c) => {
        c.workdir = {};
      },
      /working directory entries missing/,
    ],
    [
      "git ls-files not read (trackedPaths missing)",
      "staging",
      (c) => {
        delete c.workdir.trackedPaths;
      },
      /tracked paths missing/,
    ],
    [
      "a wrangler config in a parent directory",
      "staging",
      (c) => {
        c.parents[1].hasWranglerConfig = true;
      },
      /parent directory holds a wrangler config file: \/home\/runner\/work$/,
    ],
  ];
  it.each(failures)("fails: %s", (_name, target, mutate, re) => {
    const c = identityCase(target);
    mutate(c);
    expect(identity(c)).toContainEqual(expect.stringMatching(re));
  });

  it("passes a clean sparse checkout; near misses environment.md, dotenv.txt, my.env, wrangler.jsonc.bak, tracked node_modules_notes.md and node_modulesx/", () => {
    const c = identityCase("staging");
    c.workdir.entries.push("environment.md", "dotenv.txt", "wrangler.jsonc.bak", "my.env");
    expect(identity(c)).toEqual([]);
    expect(identity(identityCase("production"))).toEqual([]);
  });

  it("refuses each refused entry once, the parent-dir config flag false passes", () => {
    const c = identityCase("production");
    c.parents[0].hasWranglerConfig = false;
    c.workdir.entries.push(".env", ".env.staging", ".env.production.local", "wrangler.json", "wrangler.toml");
    c.workdir.trackedPaths.push("node_modules/x");
    expect(identity(c).filter((m: string) => /working directory holds|tracks files under node_modules/.test(m))).toHaveLength(6);
  });

  it("near miss: a variable named CLOUDFLARE_ENVX is not CLOUDFLARE_ENV", () => {
    const c = identityCase("staging");
    c.env.CLOUDFLARE_ENVX = "staging";
    expect(identity(c)).toEqual([]);
  });

  // A1.4: "`main` resolves inside `build/server/`". Wrangler 4.170.0 resolves it with
  // `path.resolve(path.resolve(configDir), rawMain)` (normalizeAndValidateMainField, wrangler-dist/cli.js:10573,
  // read 2026-12-04), so an absolute `main` names a file outside build/. posix.join("build/server", "/abs") keeps
  // it under build/server, so the check passes it today: a known defect.
  it("fails an absolute main (wrangler would load it from outside build/server/)", () => {
    const c = identityCase("production");
    c.built.main = "/home/runner/work/studio.cimelia.pl/studio.cimelia.pl/node_modules/x/index.js";
    expect(identity(c)).toContainEqual(expect.stringMatching(/main must resolve inside build\/server/));
  });

  // Verifier finding (rev 7.1 §6): a caller that omits workdir must not get a pass from a default empty tree.
  it("fails closed when called without the workdir argument", () => {
    const c = identityCase("staging");
    const problems = identityProblems(c.target, c.redirect, c.built, c.source, c.env, c.parents, c.headers);
    expect(problems).toContain("working directory entries missing");
    expect(problems).toContain("tracked paths missing");
  });

  // docs/adr/0015: these two vars are for local servers and tests. The fixture sets the var in the source as well as in
  // the build, so the check that the two agree passes it.
  it.each([
    ["staging", "SIGNUP_OPEN", "true"],
    ["production", "SIGNUP_OPEN", "false"],
    ["staging", "AUTH_RATE_LIMIT", "off"],
    ["production", "AUTH_RATE_LIMIT", "off"],
  ] as const)("decisions 1 and 2: fails a %s build whose vars hold %s=%s", (target, name, value) => {
    const c = identityCase(target);
    c.built.vars[name] = value;
    c.source.env[target].vars[name] = value;
    expect(identity(c)).toEqual([`built vars must not contain ${name}`]);
  });

  it("near miss: vars named SIGNUP_OPENED and AUTH_RATE_LIMITS pass", () => {
    const c = identityCase("production");
    for (const vars of [c.built.vars, c.source.env.production.vars])
      Object.assign(vars, { SIGNUP_OPENED: "true", AUTH_RATE_LIMITS: "off" });
    expect(identity(c)).toEqual([]);
  });
});

describe("workdirProblems (security review B1)", () => {
  it("accepts a clean tree", () => {
    expect(workdirProblems(CLEAN_WORKDIR())).toEqual([]);
  });
  it.each([".env", ".env.staging", ".env.production.local", ".env.local", "wrangler.json", "wrangler.toml"])(
    "refuses the entry %s",
    (e) => {
      const w = CLEAN_WORKDIR();
      w.entries.push(e);
      expect(workdirProblems(w)).toEqual([expect.stringContaining(`holds ${e}`)]);
    },
  );
  it.each(["node_modules/x", "node_modules/.bin/wrangler", "packages/a/node_modules/b.js"])("refuses the tracked path %s", (t) => {
    const w = CLEAN_WORKDIR();
    w.trackedPaths.push(t);
    expect(workdirProblems(w)).toEqual(["the repository tracks files under node_modules/"]);
  });
  it.each([["my.env"], ["environment.md"], ["wrangler.jsonc"], ["wrangler.json.md"], ["xwrangler.toml"]])(
    "near miss: accepts the entry %s",
    (e) => {
      const w = CLEAN_WORKDIR();
      w.entries.push(e);
      expect(workdirProblems(w)).toEqual([]);
    },
  );
  it("fails closed on a missing or non-array field (a caller that forgets to read the directory gets no pass)", () => {
    expect(workdirProblems(undefined)).toEqual(["working directory entries missing", "tracked paths missing"]);
    expect(workdirProblems({ entries: [], trackedPaths: "node_modules/x" })).toEqual(["tracked paths missing"]);
  });
});

// ------------------------------------------------------------------ place (A1.2 step 7, A5, A26)

function tree(root: string, files: Record<string, string>, symlinks: Record<string, string> = {}) {
  for (const [p, body] of Object.entries(files)) {
    const f = `${root}/${p}`;
    fs.mkdirSync(f.slice(0, f.lastIndexOf("/")), { recursive: true });
    fs.writeFileSync(f, body);
  }
  for (const [p, target] of Object.entries(symlinks)) {
    const f = `${root}/${p}`;
    fs.mkdirSync(f.slice(0, f.lastIndexOf("/")), { recursive: true });
    fs.symlinkSync(target, f);
  }
}
const GOOD_ARTIFACT = {
  "server/wrangler.json": "{}",
  "server/index.js": "export default {}",
  "server/assets/server-build.js": "x",
  "client/.assetsignore": "wrangler.json\n",
  "client/favicon.ico": "x",
  "client/assets/entry.client.js": "x",
  "client/sub/_headers": "not the root _headers",
};
function workspace() {
  const base = fs.mkdtempSync("/tmp/t7-place-");
  const artifact = `${base}/artifact`;
  const cwd = `${base}/checkout`;
  fs.mkdirSync(artifact, { recursive: true });
  fs.mkdirSync(cwd, { recursive: true });
  return { artifact, cwd };
}

describe("place", () => {
  it.each(["staging", "production"] as const)("places a %s artifact, writes the redirect, removes what was there", (target) => {
    const { artifact, cwd } = workspace();
    tree(artifact, GOOD_ARTIFACT);
    tree(cwd, {
      "build/server/stale.js": "old",
      "build/client/_redirects": "old",
      ".wrangler/deploy/config.json": '{"configPath":"elsewhere"}',
    });
    expect(place(target, artifact, cwd)).toEqual([]);
    expect(fs.readFileSync(`${cwd}/build/server/index.js`, "utf8")).toBe("export default {}");
    expect(fs.readFileSync(`${cwd}/build/client/.assetsignore`, "utf8")).toBe("wrangler.json\n");
    expect(fs.existsSync(`${cwd}/build/server/stale.js`)).toBe(false);
    expect(fs.existsSync(`${cwd}/build/client/_redirects`)).toBe(false);
    expect(JSON.parse(fs.readFileSync(`${cwd}/.wrangler/deploy/config.json`, "utf8"))).toEqual({
      configPath: "../../build/server/wrangler.json",
      auxiliaryWorkers: [],
    });
    const headers = `${cwd}/build/client/_headers`;
    if (target === "staging") expect(fs.readFileSync(headers, "utf8")).toBe("/*\n  X-Robots-Tag: noindex, nofollow\n");
    else expect(fs.existsSync(headers)).toBe(false);
  });

  const refusals: [string, Record<string, string>, Record<string, string>, RegExp][] = [
    ["a symlink", {}, { "client/link.js": "/etc/passwd" }, /symlink refused: client\/link\.js/],
    ["a symlinked directory", {}, { "server/lib": "/home" }, /symlink refused: server\/lib/],
    ["a path outside server/ and client/", { "other/x.js": "x" }, {}, /outside server\/ and client\/: other/],
    ["near miss: serverx/ is not server/", { "serverx/x.js": "x" }, {}, /outside server\/ and client\/: serverx/],
    ["a file at the top", { "x.txt": "x" }, {}, /outside server\/ and client\/: x\.txt/],
    ["a secrets dotfile", { "server/.dev.vars": "X=1" }, {}, /dotfile refused: server\/\.dev\.vars/],
    ["a dotfile in client/ other than .assetsignore", { "client/.well-known/x": "x" }, {}, /dotfile refused: client\/\.well-known/],
    ["near miss: .assetsignore in server/ is a dotfile", { "server/.assetsignore": "x" }, {}, /dotfile refused: server\/\.assetsignore/],
    ["client/_headers", { "client/_headers": "/*\n  X: y\n" }, {}, /refused, the deploy job writes headers itself: client\/_headers/],
    ["client/_redirects", { "client/_redirects": "/ /x 302" }, {}, /refused, the deploy job writes headers itself: client\/_redirects/],
  ];
  it.each(refusals)("refuses %s and places nothing", (_name, files, links, re) => {
    const { artifact, cwd } = workspace();
    tree(artifact, { ...GOOD_ARTIFACT, ...files }, links);
    tree(cwd, { "build/server/previous.js": "kept" });
    expect(place("staging", artifact, cwd)).toContainEqual(expect.stringMatching(re));
    expect(fs.readFileSync(`${cwd}/build/server/previous.js`, "utf8")).toBe("kept");
    expect(fs.existsSync(`${cwd}/.wrangler/deploy/config.json`)).toBe(false);
  });

  it("refuses an artifact without server/wrangler.json, and a missing artifact directory", () => {
    const { artifact, cwd } = workspace();
    const { "server/wrangler.json": _drop, ...rest } = GOOD_ARTIFACT;
    tree(artifact, rest);
    expect(place("production", artifact, cwd)).toContainEqual("server/wrangler.json missing");
    expect(place("production", `${artifact}-none`, cwd)).toContainEqual(expect.stringMatching(/artifact directory missing/));
  });

  it("placeProblems refuses parent and empty path segments", () => {
    expect(
      placeProblems([
        { path: "server/../x", type: "file" },
        { path: "server/wrangler.json", type: "file" },
      ]),
    ).toContainEqual("bad path: server/../x");
    expect(
      placeProblems([
        { path: "client//x", type: "file" },
        { path: "server/wrangler.json", type: "file" },
      ]),
    ).toContainEqual("bad path: client//x");
  });

  it("refuses an unknown target before touching anything", () => {
    const { artifact, cwd } = workspace();
    tree(artifact, GOOD_ARTIFACT);
    expect(() => place("preview", artifact, cwd)).toThrow(/unknown target/);
    expect(fs.existsSync(`${cwd}/build`)).toBe(false);
  });
});

// ------------------------------------------------------------------ secrets list, versions

describe("wrangler output readers", () => {
  it("missingSecrets reads `secret list --format json`, banner lines before the JSON included", () => {
    const out = ' ⛅️ wrangler 4.170.0\n────\n[\n  {\n    "name": "BETTER_AUTH_SECRET",\n    "type": "secret_text"\n  }\n]\n';
    expect(missingSecrets(["BETTER_AUTH_SECRET"], out)).toEqual([]);
    expect(missingSecrets(["BETTER_AUTH_SECRET"], '[{"name":"BETTER_AUTH_SECRET_OLD","type":"secret_text"}]')).toEqual([
      "BETTER_AUTH_SECRET",
    ]);
    expect(missingSecrets(["BETTER_AUTH_SECRET"], "[]")).toEqual(["BETTER_AUTH_SECRET"]);
    expect(() => missingSecrets(["X"], "✘ [ERROR] Authentication error [code: 10000]")).toThrow();
  });

  const UUID = "0f9e8d7c-6b5a-4f3e-9d2c-1b0a9f8e7d6c";
  it("uploadedVersionId takes the one version-upload line", () => {
    const lines = [
      '{"type":"wrangler-session","version":1}',
      `{"type":"version-upload","version_id":"${UUID}","worker_name":"cimelia-inventory-staging"}`,
      "not json",
      "",
    ];
    expect(uploadedVersionId(lines)).toBe(UUID);
  });
  it.each([
    ["no version-upload line", ['{"type":"wrangler-session"}']],
    ["two version-upload lines", [`{"type":"version-upload","version_id":"${UUID}"}`, `{"type":"version-upload","version_id":"${UUID}"}`]],
    ["a version_id that is not a UUID", ['{"type":"version-upload","version_id":"latest"}']],
    ["near miss: a UUID with a suffix", [`{"type":"version-upload","version_id":"${UUID}x"}`]],
  ])("uploadedVersionId throws on %s", (_name, lines) => {
    expect(() => uploadedVersionId(lines)).toThrow();
  });

  it("activeVersion picks the newest deployment's first version, or null", () => {
    const list = JSON.stringify([
      { created_on: "2026-12-01T00:00:00Z", versions: [{ version_id: "11111111-1111-4111-8111-111111111111" }] },
      { created_on: "2026-12-03T00:00:00Z", versions: [{ version_id: UUID }] },
      { created_on: "2026-12-02T00:00:00Z", versions: [{ version_id: "22222222-2222-4222-8222-222222222222" }] },
    ]);
    expect(activeVersion(list)).toBe(UUID);
    expect(activeVersion("[]")).toBeNull();
    expect(activeVersion("garbage")).toBeNull();
    expect(activeVersion('[{"created_on":"x","versions":[{"version_id":"$(id)"}]}]')).toBeNull();
  });
});

// ------------------------------------------------------------------ pending migrations

/**
 * Real `wrangler d1 migrations list` output: wrangler 4.170.0, run 2026-12-04 by the tester as
 * `wrangler d1 migrations list cimelia-inventory --local --persist-to <scratch>` on this tree's migrations/
 * (a fresh local database, then after `migrations apply --local`). Local, not --remote; the table format is the
 * same code path (docs/deploy/auto-deploy.md §2a notes).
 */
const LIST_PENDING = `
 ⛅️ wrangler 4.170.0 (update available 4.171.0)
───────────────────────────────────────────────
Resource location: local

Use --remote if you want to access the remote instance.

Migrations to be applied:
┌────────────────────────────────┐
│ Name                           │
├────────────────────────────────┤
│ 0000_init.sql                  │
├────────────────────────────────┤
│ 0001_talented_johnny_storm.sql │
├────────────────────────────────┤
│ 0002_loose_morph.sql           │
└────────────────────────────────┘
`;
const LIST_NONE = `
 ⛅️ wrangler 4.170.0 (update available 4.171.0)
───────────────────────────────────────────────
Resource location: local

Use --remote if you want to access the remote instance.

✅ No migrations to apply!
`;

describe("pendingMigrations", () => {
  it("reads the real pending table", () => {
    expect(pendingMigrations(LIST_PENDING)).toEqual(["0000_init.sql", "0001_talented_johnny_storm.sql", "0002_loose_morph.sql"]);
  });
  it("reads the real 'none' output", () => {
    expect(pendingMigrations(LIST_NONE)).toEqual([]);
  });
  it("reads the table with ANSI colours", () => {
    const coloured = LIST_PENDING.replace("Migrations to be applied:", "\x1b[1mMigrations to be applied:\x1b[0m").replace(
      "0000_init.sql",
      "\x1b[32m0000_init.sql\x1b[39m",
    );
    expect(pendingMigrations(coloured)).toEqual(["0000_init.sql", "0001_talented_johnny_storm.sql", "0002_loose_morph.sql"]);
  });
  it.each([
    ["an unrecognised output", "✘ [ERROR] Couldn't find a D1 DB with the name or binding 'x'"],
    ["near miss: 'No migrations to apply' without the '!'", LIST_NONE.replace("apply!", "apply")],
    ["both 'none' and a table", `${LIST_NONE}\nMigrations to be applied:\n│ 0003_x.sql │\n`],
    ["a table with no names", "Migrations to be applied:\n┌──┐\n│ Name │\n└──┘\n"],
    ["a row whose name is malformed", LIST_PENDING.replace("└", "│ 0003-bad name.sql             │\n└")],
    ["near miss: a row whose name ends .SQL", LIST_PENDING.replace("└", "│ 0003_x.SQL                     │\n└")],
  ])("throws on %s", (_name, text) => {
    expect(() => pendingMigrations(text)).toThrow();
  });
});

// ------------------------------------------------------------------ migration guard (draft §2e, P19)

const realMigrations = import.meta.glob("../migrations/**/*", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const ACK = "-- deploy-ack: destructive";

class Exit extends Error {
  constructor(readonly code: number) {
    super(`exit ${code}`);
  }
}

/** Writes the real migrations/ (unless `real` is false) plus `files` to a fresh dir; returns its migrations path. */
function migrationsDir(files: Record<string, string>, real = true) {
  const dir = `${fs.mkdtempSync("/tmp/t7-guard-")}/migrations`;
  const all: Record<string, string> = {};
  if (real) for (const [k, v] of Object.entries(realMigrations)) all[k.replace(/^\.\.\/migrations\//, "")] = v;
  tree(dir, { ...all, ...files });
  return dir;
}

/** Runs the guard CLI as `node migration-guard.mjs <dir> <pending...>` and returns its exit code and output. */
async function guard(dir: string, pending: string[]) {
  const errors: string[] = [];
  const logs: string[] = [];
  const argv = process.argv;
  process.argv = ["node", ".github/scripts/migration-guard.mjs", dir, ...pending];
  vi.spyOn(process, "exit").mockImplementation(((code?: number) => {
    throw new Exit(code ?? 0);
  }) as never);
  vi.spyOn(console, "error").mockImplementation((m: unknown) => {
    errors.push(String(m));
  });
  vi.spyOn(console, "log").mockImplementation((m: unknown) => {
    logs.push(String(m));
  });
  vi.resetModules();
  let code = 0;
  try {
    await import("../.github/scripts/migration-guard.mjs");
  } catch (e) {
    if (!(e instanceof Exit)) throw e;
    code = e.code;
  } finally {
    process.argv = argv;
    vi.restoreAllMocks();
  }
  return { code, errors, logs, out: [...errors, ...logs].join("\n") };
}
const pendingFile = async (sql: string) => guard(migrationsDir({ "0003_x.sql": sql }), ["0003_x.sql"]);

describe("migration guard", () => {
  afterEach(() => vi.restoreAllMocks());

  it("passes the real migrations/ with all four pending, and names the ten protected parents", async () => {
    const r = await guard(migrationsDir({}), [
      "0000_init.sql",
      "0001_talented_johnny_storm.sql",
      "0002_loose_morph.sql",
      "0003_quiet_morlun.sql",
    ]);
    expect(r.errors).toEqual([]);
    expect(r.code).toBe(0);
    expect(r.out).toContain(
      "protected parents: bead, category, design, item, location, oauth_client, oauth_refresh_token, oauth_resource, session, user",
    );
  });

  it.each([
    ["only a hand-run comment and SELECT 1", "-- applied by hand, see docs/deploy/manual-migrations/0003_x.sql\nSELECT 1;\n"],
    ["DROP TABLE stock_movement with the ack on its own line", `${ACK}\nDROP TABLE stock_movement;\n`],
    ["REPLACE INTO stock_movement with the ack (stock_movement is not a parent)", `${ACK}\nREPLACE INTO stock_movement VALUES (1);\n`],
    ["ALTER TABLE stock_movement RENAME TO d2 with the ack", `${ACK}\nALTER TABLE stock_movement RENAME TO d2;\n`],
    [
      "plain CREATE TABLE, CREATE INDEX, ADD COLUMN, INSERT",
      "CREATE TABLE t (id text);\nCREATE UNIQUE INDEX i ON t (id);\nALTER TABLE t ADD COLUMN x text;\nALTER TABLE t ADD y text;\nINSERT INTO t (id) VALUES ('a');\n",
    ],
  ])("passes: %s", async (_name, sql) => {
    const r = await pendingFile(sql);
    expect(r.errors).toEqual([]);
    expect(r.code).toBe(0);
  });

  it.each([
    ["DROP/**/TABLE x", "DROP/**/TABLE x;"],
    ["DELETE and FROM on separate lines", "DELETE\nFROM design;"],
    ["UPDATE and SET on separate lines", "UPDATE design\nSET name = 'x';"],
    ["ALTER TABLE t DROP col", "ALTER TABLE design DROP name;"],
    ["ALTER TABLE ADD CONSTRAINT", "ALTER TABLE design ADD CONSTRAINT c CHECK (1);"],
    ["REPLACE INTO t", "REPLACE INTO stock_movement VALUES (1);"],
    ["INSERT OR REPLACE INTO t", "INSERT OR REPLACE INTO stock_movement VALUES (1);"],
    ["DROP VIEW v", "DROP VIEW v;"],
    ["DROP TRIGGER tr", "DROP TRIGGER tr;"],
    ["PRAGMA foreign_keys=OFF", "PRAGMA foreign_keys=OFF;"],
    ["ALTER TABLE stock_movement RENAME TO d2", "ALTER TABLE stock_movement RENAME TO d2;"],
    ["an upsert", "INSERT INTO t(a) VALUES(1) ON CONFLICT(a) DO UPDATE SET a=2;"],
    ["ON / CONFLICT DO NOTHING split across lines", "INSERT INTO t(a) VALUES(1) ON\nCONFLICT DO NOTHING;"],
    ["a statement after a string that holds --", "INSERT INTO t VALUES('--'); DROP TABLE x;"],
    ["the ack inside a string literal", `INSERT INTO t VALUES('\n${ACK}\n'); DROP TABLE stock_movement;`],
    ["the ack as a trailing comment", `DROP TABLE stock_movement; ${ACK}`],
    ["near miss: the ack with a typo", "-- deploy-ack: destructiv\nDROP TABLE stock_movement;"],
  ])("fails without the ack: %s", async (_name, sql) => {
    const r = await pendingFile(sql);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/not on the allowlist and no '-- deploy-ack: destructive' comment line/);
  });

  it.each([
    ["DROP TABLE category", "DROP TABLE category;", /DROP TABLE category: parent/],
    ["DROP TABLE `bead`", "DROP TABLE `bead`;", /DROP TABLE bead: parent/],
    ['DROP TABLE "user"', 'DROP TABLE "user";', /DROP TABLE user: parent/],
    ["DROP TABLE IF EXISTS main.oauth_client", "DROP TABLE IF EXISTS main.oauth_client;", /DROP TABLE main\.oauth_client: parent/],
    ["DROP TABLE location", "DROP TABLE location;", /parent/],
    // design became a parent in Phase 4: design_deduction cascades from it and shopping_item.source_design_id is set null.
    ["DROP TABLE design", "DROP TABLE design;", /DROP TABLE design: parent/],
    ["ALTER TABLE design RENAME TO d2", "ALTER TABLE design RENAME TO d2;", /RENAME TO: parent/],
    ["DROP TABLE session", "DROP TABLE session;", /parent/],
    [
      "a Drizzle-style rebuild of item",
      "CREATE TABLE __new_item (id text);\nINSERT INTO __new_item SELECT id FROM item;\nDROP TABLE item;\nALTER TABLE __new_item RENAME TO item;",
      /DROP TABLE item: parent/,
    ],
    ["ALTER TABLE `user` RENAME TO u2", "ALTER TABLE `user` RENAME TO u2;", /RENAME TO: parent/],
    ["ALTER TABLE category RENAME TO c2", "ALTER TABLE category RENAME TO c2;", /RENAME TO: parent/],
    ["DELETE FROM d1_migrations", "DELETE FROM d1_migrations;", /d1_migrations\. Hard block/],
    ["INSERT INTO d1_migrations", "INSERT INTO d1_migrations (name) VALUES ('0099_x.sql');", /d1_migrations\. Hard block/],
    ['UPDATE "d1_migrations"', `UPDATE "d1_migrations" SET name = 'x';`, /d1_migrations\. Hard block/],
    ["REPLACE INTO user", "REPLACE INTO user VALUES ('x');", /REPLACE into user/],
    ["INSERT OR REPLACE INTO `category`", "INSERT OR REPLACE INTO `category` VALUES ('x');", /REPLACE into category/],
    ["INSERT OR REPLACE INTO main.session", "INSERT OR REPLACE INTO main.session VALUES ('x');", /REPLACE into main\.session/],
    ["UPDATE OR REPLACE user", "UPDATE OR REPLACE user SET id = 'x' WHERE id = 'y';", /REPLACE into user/],
    ["WITH … INSERT OR REPLACE INTO bead", "WITH s AS (SELECT 1) INSERT OR REPLACE INTO bead SELECT * FROM s;", /REPLACE into bead/],
  ])("fails even with the ack (hard block): %s", async (_name, sql, re) => {
    const r = await pendingFile(`${ACK}\n${sql}\n`);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(re);
  });

  it("a parent known only from the snapshot is a hard block; near miss: onDelete no action is not", async () => {
    const snapshot = (onDelete: string) =>
      JSON.stringify({ tables: { post: { foreignKeys: { post_tag_fk: { tableTo: "tag", onDelete, onUpdate: "no action" } } } } });
    const files = (onDelete: string) => ({
      "0000_a.sql": "CREATE TABLE tag (id text);\nCREATE TABLE post (id text, tag_id text);\n",
      "meta/_journal.json": "{}",
      "meta/0000_snapshot.json": snapshot(onDelete),
      "0001_drop.sql": `${ACK}\nDROP TABLE tag;\n`,
    });
    const blocked = await guard(migrationsDir(files("set null"), false), ["0001_drop.sql"]);
    expect(blocked.code).toBe(1);
    expect(blocked.out).toMatch(/DROP TABLE tag: parent/);
    const allowed = await guard(migrationsDir(files("no action"), false), ["0001_drop.sql"]);
    expect(allowed.errors).toEqual([]);
    expect(allowed.code).toBe(0);
  });

  it.each([
    ["migrations/extra/0003_x.sql", { "extra/0003_x.sql": "SELECT 1;" }],
    ["migrations/0003-bad-name.sql", { "0003-bad-name.sql": "SELECT 1;" }],
    ["migrations/notes.txt", { "notes.txt": "x" }],
    ["migrations/meta/other.json", { "meta/other.json": "{}" }],
    ["migrations/.DS_Store", { ".DS_Store": "x" }],
    ["near miss: meta/0003_snapshot.json.bak", { "meta/0003_snapshot.json.bak": "{}" }],
  ])("layout: fails on %s", async (_name, files) => {
    const r = await guard(migrationsDir(files), []);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/not NNNN_name\.sql at the top level and not Drizzle metadata/);
  });

  it("fails on a pending name with no file, an empty file, a comment-only file, and no snapshot", async () => {
    expect((await guard(migrationsDir({}), ["0009_missing.sql"])).out).toMatch(/listed as pending but missing or misnamed/);
    expect((await pendingFile("")).out).toMatch(/empty or comment-only/);
    expect((await pendingFile("-- only a comment\n/* and another */\n")).out).toMatch(/empty or comment-only/);
    const noSnap = await guard(migrationsDir({ "0000_a.sql": "CREATE TABLE a (id text);" }, false), ["0000_a.sql"]);
    expect(noSnap.code).toBe(1);
    expect(noSnap.out).toMatch(/no Drizzle snapshot found/);
  });

  it("exits 2 with no migrations directory", async () => {
    const r = await guard("/tmp/t7-no-such-dir", []);
    expect(r.code).toBe(2);
  });
});

// ------------------------------------------------------------------ staged gate (A1.3, A10)

const FIRST = "1".repeat(40);
const SECOND = "2".repeat(40);
const run = (o: Json = {}) => ({
  id: 100,
  path: ".github/workflows/deploy.yml",
  head_branch: "develop",
  event: "push",
  head_sha: SECOND,
  conclusion: "success",
  created_at: "2026-12-04T10:00:00Z",
  ...o,
});
const stagingJob = (o: Json = {}) => ({
  name: "deploy-staging",
  conclusion: "success",
  steps: [
    { name: "Set up job", conclusion: "success" },
    { name: "deploy-target", conclusion: "success" },
    { name: "deployed", conclusion: "success" },
  ],
  ...o,
});
function gateFacts(): Json {
  return {
    parents: [FIRST, SECOND],
    secondParentOnDevelop: true,
    treeEqual: true,
    runs: [run()],
    jobsRunId: 100,
    jobs: [
      { name: "check / check", conclusion: "success" },
      { name: "build", conclusion: "success" },
      stagingJob(),
      { name: "release-pr", conclusion: "success" },
    ],
    actor: "rafalwolak",
    triggeringActor: "rafalwolak",
    releaseMerger: "rafalwolak",
  };
}

describe("stagedGateProblems", () => {
  it("passes a merge of a develop commit that staging deployed", () => {
    expect(stagedGateProblems(gateFacts())).toEqual([]);
  });

  it("passes when an older failed run is followed by a newer successful one, listed in either order", () => {
    const f = gateFacts();
    f.runs = [run({ id: 100, conclusion: "failure" }), run({ id: 101, created_at: "2026-12-04T11:00:00Z" })];
    f.jobsRunId = 101;
    expect(stagedGateProblems(f)).toEqual([]);
    f.runs.reverse();
    expect(stagedGateProblems(f)).toEqual([]);
  });

  const failures: [string, (f: Json) => void, RegExp][] = [
    [
      "a non-merge commit",
      (f) => {
        f.parents = [FIRST];
      },
      /exactly 2 parents, has 1/,
    ],
    [
      "an octopus merge",
      (f) => {
        f.parents = [FIRST, SECOND, "3".repeat(40)];
      },
      /exactly 2 parents, has 3/,
    ],
    [
      "a second parent not on develop",
      (f) => {
        f.secondParentOnDevelop = false;
      },
      /not an ancestor of origin\/develop/,
    ],
    [
      "a tree that differs from HEAD^2",
      (f) => {
        f.treeEqual = false;
      },
      /tree of HEAD differs/,
    ],
    [
      "no deploy.yml push run on develop for HEAD^2",
      (f) => {
        f.runs = [];
      },
      /no \.github\/workflows\/deploy\.yml push run/,
    ],
    [
      "a newest run of another workflow file",
      (f) => {
        f.runs = [run({ path: ".github/workflows/ci.yml" })];
      },
      /path is/,
    ],
    [
      "near miss: deploy.yaml is not deploy.yml",
      (f) => {
        f.runs = [run({ path: ".github/workflows/deploy.yaml" })];
      },
      /path is/,
    ],
    [
      "a newest run on another branch",
      (f) => {
        f.runs = [run({ head_branch: "main" })];
      },
      /head_branch is "main"/,
    ],
    [
      "a newest run from workflow_dispatch",
      (f) => {
        f.runs = [run({ event: "workflow_dispatch" })];
      },
      /event is "workflow_dispatch"/,
    ],
    [
      "a newest run for another commit",
      (f) => {
        f.runs = [run({ head_sha: FIRST })];
      },
      /head_sha is/,
    ],
    [
      "a newest run still in progress",
      (f) => {
        f.runs = [run({ conclusion: null })];
      },
      /has not finished/,
    ],
    [
      "a deploy-staging job that failed",
      (f) => {
        f.jobs = [stagingJob({ conclusion: "failure" })];
      },
      /deploy-staging conclusion is "failure"/,
    ],
    [
      "a deploy-staging job that was skipped",
      (f) => {
        f.jobs = [stagingJob({ conclusion: "skipped" })];
      },
      /deploy-staging conclusion is "skipped"/,
    ],
    [
      "an older successful run, then a newer failed one (listed oldest first)",
      (f) => {
        f.runs = [run({ id: 100 }), run({ id: 101, created_at: "2026-12-04T11:00:00Z", conclusion: "failure" })];
        f.jobsRunId = 101;
        f.jobs = [stagingJob({ conclusion: "failure" })];
      },
      /run 101: deploy-staging conclusion is "failure"/,
    ],
    [
      "jobs read for the older run, not the newest",
      (f) => {
        f.runs = [run({ id: 100 }), run({ id: 101, created_at: "2026-12-04T11:00:00Z" })];
        f.jobsRunId = 100;
      },
      /jobs were read for run 100, not the newest run 101/,
    ],
    [
      "a stale-commit skip (the deployed step skipped)",
      (f) => {
        f.jobs = [
          stagingJob({
            steps: [
              { name: "deploy-target", conclusion: "success" },
              { name: "deployed", conclusion: "skipped" },
            ],
          }),
        ];
      },
      /did not deploy/,
    ],
    [
      "no deployed step",
      (f) => {
        f.jobs = [stagingJob({ steps: [{ name: "deploy-target", conclusion: "success" }] })];
      },
      /did not deploy/,
    ],
    [
      "near miss: a step named deployedx",
      (f) => {
        f.jobs = [stagingJob({ steps: [{ name: "deployedx", conclusion: "success" }] })];
      },
      /did not deploy/,
    ],
    [
      "no deploy-staging job",
      (f) => {
        f.jobs = [{ name: "build", conclusion: "success" }];
      },
      /found 0/,
    ],
    [
      "near miss: a job named deploy-staging-x",
      (f) => {
        f.jobs = [stagingJob({ name: "deploy-staging-x" })];
      },
      /found 0/,
    ],
    [
      "two deploy-staging jobs",
      (f) => {
        f.jobs = [stagingJob(), stagingJob({ conclusion: "failure" })];
      },
      /found 2/,
    ],
    [
      "an actor other than RELEASE_MERGER",
      (f) => {
        f.actor = "someone";
      },
      /github\.actor "someone" is not RELEASE_MERGER/,
    ],
    [
      "a triggering actor other than RELEASE_MERGER",
      (f) => {
        f.triggeringActor = "github-actions[bot]";
      },
      /triggering_actor .* is not RELEASE_MERGER/,
    ],
    [
      "RELEASE_MERGER unset",
      (f) => {
        f.releaseMerger = "";
      },
      /RELEASE_MERGER is unset or malformed/,
    ],
    [
      "near miss: RELEASE_MERGER with a space",
      (f) => {
        f.releaseMerger = "rafalwolak ";
        f.actor = "rafalwolak ";
        f.triggeringActor = "rafalwolak ";
      },
      /RELEASE_MERGER is unset or malformed/,
    ],
  ];
  it.each(failures)("fails: %s", (_name, mutate, re) => {
    const f = gateFacts();
    mutate(f);
    expect(stagedGateProblems(f)).toContainEqual(expect.stringMatching(re));
  });

  it("checks the actor also on a non-merge commit", () => {
    const f = gateFacts();
    f.parents = [FIRST];
    f.actor = "someone";
    expect(stagedGateProblems(f)).toContainEqual(expect.stringMatching(/github\.actor/));
  });

  it("newestRun sorts by created_at, then by id", () => {
    expect(newestRun([run({ id: 1, created_at: "2026-12-04T12:00:00Z" }), run({ id: 2, created_at: "2026-12-04T11:00:00Z" })]).id).toBe(1);
    expect(newestRun([run({ id: 1 }), run({ id: 2 })]).id).toBe(2);
    expect(newestRun([])).toBeNull();
  });
});

// ------------------------------------------------------------------ release PR body (A1.5, A27)

describe("releasePrBody", () => {
  const listL = parseListL(listLRaw);

  it("reads the real list-l.txt without its comments", () => {
    expect(listL).toContain(".github/**");
    expect(listL).toContain("test/deploy-*.test.ts");
    expect(listL).toContain("e2e/staging/setup/**");
    expect(listL.some((p) => p.includes("#") || p.includes(" "))).toBe(false);
  });

  it("matches list-L paths with their near misses", () => {
    const changed = [
      ".github/workflows/deploy.yml",
      ".githubx/x.yml",
      "test/deploy-scripts.test.ts",
      "test/deployx.test.ts",
      "test/deploy-x.test.tsx",
      "wrangler.jsonc",
      "app/wrangler.jsonc",
      "package.json",
      "packages.json",
      "migrations/0003_x.sql",
      "migrationsx/0003_x.sql",
      "e2e/staging/setup/secret-pipe.sh",
      "e2e/staging/setupx/a.sh",
      "e2e/staging/smoke.md",
      "app/routes.ts",
      ".npmrc",
      ".pnpmfile.cjs",
    ];
    expect(listLMatches(changed, listL)).toEqual([
      ".github/workflows/deploy.yml",
      ".npmrc",
      ".pnpmfile.cjs",
      "e2e/staging/setup/secret-pipe.sh",
      "migrations/0003_x.sql",
      "package.json",
      "test/deploy-scripts.test.ts",
      "wrangler.jsonc",
    ]);
  });

  it("list L holds the B1 patterns: dotenv files (root and nested), wrangler.json, wrangler.toml", () => {
    expect(listL).toEqual(expect.arrayContaining([".env*", "**/.env*", "wrangler.json", "wrangler.toml"]));
  });

  it("matches dotenv files and the other wrangler configs, with near misses", () => {
    const changed = [
      ".env",
      ".env.staging",
      ".env.production.local",
      "app/.env.staging",
      "wrangler.json",
      "wrangler.toml",
      "my.env",
      "envs/x",
      "app/environment.ts",
      "wrangler.json.md",
      "docs/wrangler.tomlx",
    ];
    expect(listLMatches(changed, listL)).toEqual([
      ".env",
      ".env.production.local",
      ".env.staging",
      "app/.env.staging",
      "wrangler.json",
      "wrangler.toml",
    ]);
  });

  it("releasePrBody flags a .env.staging change in the list-L section (before the commits)", () => {
    const body = releasePrBody(["app/x.ts", ".env.staging"], listL, ["chore: x"], { id: "x", url: "u" });
    expect(body.startsWith("## Pipeline paths changed (list L)\n")).toBe(true);
    const at = body.indexOf("- `.env.staging`");
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(body.indexOf("## Commits in main..develop"));
    expect(body).not.toContain("\nnone\n\n## Commits");
  });

  it("puts the list-L section first, then the commits and the staging version", () => {
    const body = releasePrBody(["app/x.ts", ".github/actions/deploy-target/action.yml"], listL, ["feat: a", "fix: b"], {
      id: "0f9e8d7c-6b5a-4f3e-9d2c-1b0a9f8e7d6c",
      url: "https://preview-studio.cimelia.pl",
    });
    expect(body.startsWith("## Pipeline paths changed (list L)\n")).toBe(true);
    const listAt = body.indexOf("- `.github/actions/deploy-target/action.yml`");
    const commitsAt = body.indexOf("## Commits in main..develop");
    expect(listAt).toBeGreaterThan(0);
    expect(listAt).toBeLessThan(commitsAt);
    expect(body).not.toContain("app/x.ts");
    expect(body).toContain("- feat: a\n- fix: b");
    expect(body).toContain("0f9e8d7c-6b5a-4f3e-9d2c-1b0a9f8e7d6c");
  });

  it('says "none" when no list-L path changed', () => {
    const body = releasePrBody(["app/x.ts", ".githubx/y"], listL, ["feat: a"], { id: "x", url: "u" });
    expect(body.startsWith("## Pipeline paths changed (list L)\n\nnone\n")).toBe(true);
  });

  it("keeps a backtick in a path from breaking out of the code span", () => {
    const body = releasePrBody([".github/a`b"], listL, [], { id: "x", url: "u" });
    expect(body).toContain("- `.github/a'b`");
  });
});

// ------------------------------------------------------------------ smoke predicates (A1.6)

const res = (status: number, headers: Record<string, string> = {}, body = "") => ({ status, headers: new Headers(headers), body });
const check = (target: string, path: string) => {
  const c = checksFor(target).find(([, p]: [string, string]) => p === path);
  if (!c) throw new Error(`no check for ${path}`);
  return c[2] as (r: ReturnType<typeof res>) => string | null;
};

describe("smoke checksFor", () => {
  const META = "/.well-known/oauth-authorization-server/api/auth";
  it("staging metadata: issuer and noindex", () => {
    const ok = res(200, { "x-robots-tag": "noindex, nofollow" }, JSON.stringify({ issuer: "https://preview-studio.cimelia.pl/api/auth" }));
    expect(check("staging", META)(ok)).toBeNull();
    expect(check("staging", META)(res(200, {}, ok.body))).toMatch(/noindex/);
    expect(
      check("staging", META)(res(200, { "x-robots-tag": "noindex" }, JSON.stringify({ issuer: "https://studio.cimelia.pl/api/auth" }))),
    ).toMatch(/issuer/);
  });
  it("production metadata has no X-Robots-Tag", () => {
    const body = JSON.stringify({ issuer: "https://studio.cimelia.pl/api/auth" });
    expect(check("production", META)(res(200, {}, body))).toBeNull();
    expect(check("production", META)(res(200, { "x-robots-tag": "noindex" }, body))).toMatch(/must not send X-Robots-Tag/);
  });
  it("staging / goes to the Access login host; near miss: a host that only starts with it", () => {
    expect(check("staging", "/")(res(302, { location: "https://design4pro.cloudflareaccess.com/cdn-cgi/access/login/x" }))).toBeNull();
    expect(check("staging", "/")(res(302, { location: "https://design4pro.cloudflareaccess.com.evil.test/login" }))).toMatch(
      /redirects to/,
    );
    expect(check("staging", "/")(res(200))).toMatch(/expected 302/);
  });
  it("staging robots.txt must be disallow-all; near miss: Disallow: /admin", () => {
    expect(check("staging", "/robots.txt")(res(200, {}, "User-agent: *\nDisallow: /\n"))).toBeNull();
    expect(check("staging", "/robots.txt")(res(200, {}, "User-agent: *\nDisallow: /admin\n"))).not.toBeNull();
  });
  it("/mcp must be 401 with WWW-Authenticate", () => {
    expect(check("production", "/mcp")(res(401, { "www-authenticate": 'Bearer resource_metadata="x"' }))).toBeNull();
    expect(check("production", "/mcp")(res(401))).toMatch(/without WWW-Authenticate/);
  });
  it("refuses an unknown target", () => {
    expect(() => checksFor("preview")).toThrow(/unknown target/);
  });
});

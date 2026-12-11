// Deploy-job checks for one target (plan docs/plans/studio-staging.md §3.6, App. A1.2, A1.4). List L.
// Imports only node: built-ins (App. A2 rule 7). Run from the checkout root (the studio repo root).
//
// usage: node .github/scripts/wrangler-config-check.mjs <mode> ...
//   resolve <target> <github.ref>      prints the target row as key=value lines (for $GITHUB_OUTPUT);
//                                      exit 1 unless (staging, refs/heads/develop) or (production, refs/heads/main)
//   source <target>                    checks wrangler.jsonc env.<target> against the target table
//   place <target> <artifactDir>       checks the downloaded artifact, copies it to build/, writes the
//                                      redirect .wrangler/deploy/config.json and, for staging only, build/client/_headers
//   identity <target>                  identity and key check of the placed build (App. A1.4)
//   secrets-check <target> <file>      every name in env.<target>.secrets.required is in `wrangler secret list` JSON
//   prev-version <file>                prints the active version id from `wrangler deployments list --json`, or "unknown"
//   version-id <dir>                   prints the version_id of the one version-upload line in the wrangler output dir
//
// The target table lives only here (App. A1.2).

import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, posix, resolve as resolvePath } from "node:path";
import { fileURLToPath } from "node:url";

export const TARGETS = Object.freeze({
  staging: Object.freeze({
    target: "staging",
    branch: "develop",
    ref: "refs/heads/develop",
    dbName: "cimelia-studio-staging",
    bucket: "cimelia-studio-staging-images",
    site: "https://preview-studio.cimelia.pl",
    allowedHosts: Object.freeze(["preview-studio.cimelia.pl"]),
    worker: "cimelia-inventory-staging",
    workersDev: false,
    targetEnvironment: "staging",
    accessLoginHost: "design4pro.cloudflareaccess.com",
  }),
  production: Object.freeze({
    target: "production",
    branch: "main",
    ref: "refs/heads/main",
    dbName: "cimelia-inventory",
    bucket: "cimelia-inventory-images",
    site: "https://studio.cimelia.pl",
    allowedHosts: Object.freeze(["inventory.cimelia.pl", "studio.cimelia.pl"]),
    worker: "cimelia-inventory",
    workersDev: true,
    targetEnvironment: "production",
    accessLoginHost: null,
  }),
});

/** The staging-only build/client/_headers (D18). Written by `place`, compared by `identity`. */
export const STAGING_HEADERS = "/*\n  X-Robots-Tag: noindex, nofollow\n";
/** The redirect wrangler follows (P1, P20b). Written by `place`, never taken from the artifact. */
export const REDIRECT = Object.freeze({ configPath: "../../build/server/wrangler.json", auxiliaryWorkers: [] });

const ACCESS_TEAM_DOMAIN_RE = /^[a-z0-9-]+\.cloudflareaccess\.com$/;
const FORBIDDEN_BUILT_KEYS = ["build", "alias", "define", "tsconfig", "minify", "base_dir", "find_additional_modules"];
/** Vars for local servers and tests only: they open signup or switch the auth rate limits off (docs/adr/0015). */
const FORBIDDEN_BUILT_VARS = ["SIGNUP_OPEN", "AUTH_RATE_LIMIT"];
/** Keys that inherit from the top level when an environment does not set them. */
const INHERITED = ["compatibility_date", "compatibility_flags", "observability", "upload_source_maps"];

const here = dirname(fileURLToPath(import.meta.url));
const BUILT_CONFIG_KEYS_FILE = join(here, "built-config-keys.json");
let builtConfigKeysCache = null;

/** The recorded built-config-keys.json, read on first use (not at import, so workerd can import this module). */
export function loadBuiltConfigKeys(file = BUILT_CONFIG_KEYS_FILE) {
  if (file !== BUILT_CONFIG_KEYS_FILE) return JSON.parse(readFileSync(file, "utf8"));
  builtConfigKeysCache ??= JSON.parse(readFileSync(file, "utf8"));
  return builtConfigKeysCache;
}

/** Lazy view of the committed file: each property reads it on first access. */
export const BUILT_CONFIG_KEYS = Object.freeze({
  get source() { return loadBuiltConfigKeys().source; },
  get keys() { return loadBuiltConfigKeys().keys; },
  get fixed() { return loadBuiltConfigKeys().fixed; },
});

// ---------------------------------------------------------------- helpers

/** JSONC reader: drops // and /* *\/ comments outside strings and trailing commas, then JSON.parse. Throws on bad input. */
export function parseJsonc(text) {
  let out = "";
  let i = 0;
  let inString = false;
  while (i < text.length) {
    const c = text[i];
    const n = text[i + 1];
    if (inString) {
      out += c;
      if (c === "\\") { out += n ?? ""; i += 2; continue; }
      if (c === '"') inString = false;
      i++;
      continue;
    }
    if (c === '"') { inString = true; out += c; i++; continue; }
    if (c === "/" && n === "/") { while (i < text.length && text[i] !== "\n") i++; continue; }
    if (c === "/" && n === "*") {
      const end = text.indexOf("*/", i + 2);
      if (end < 0) throw new Error("unterminated /* comment");
      i = end + 2;
      out += " ";
      continue;
    }
    out += c;
    i++;
  }
  if (inString) throw new Error("unterminated string");
  // Trailing commas, outside strings: re-scan so a ",}" inside a string is never touched.
  let res = "";
  inString = false;
  for (let j = 0; j < out.length; j++) {
    const c = out[j];
    if (inString) {
      res += c;
      if (c === "\\") { res += out[j + 1] ?? ""; j++; continue; }
      if (c === '"') inString = false;
      continue;
    }
    if (c === '"') { inString = true; res += c; continue; }
    if (c === ",") {
      let k = j + 1;
      while (k < out.length && /\s/.test(out[k])) k++;
      if (out[k] === "}" || out[k] === "]") continue;
    }
    res += c;
  }
  return JSON.parse(res);
}

/** Deep equality for JSON values; object key order does not matter. */
export function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  const ka = Object.keys(a).sort();
  const kb = Object.keys(b).sort();
  return deepEqual(ka, kb) && ka.every((k) => deepEqual(a[k], b[k]));
}

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function row(target) {
  if (!Object.hasOwn(TARGETS, target)) throw new Error(`unknown target "${target}"`);
  return TARGETS[target];
}

/** Host of a route entry, lower-cased, without scheme, path or port. */
function routeHost(r) {
  const p = typeof r === "string" ? r : r?.pattern;
  return String(p ?? "").toLowerCase().replace(/^https?:\/\//, "").split(/[/:]/)[0];
}

function routeProblems(where, routes, t) {
  const p = [];
  if (!Array.isArray(routes) || routes.length === 0) return [`${where}: routes must be a non-empty array`];
  for (const r of routes) {
    if (!isObject(r) || r.custom_domain !== true) p.push(`${where}: every route must be a custom domain: ${JSON.stringify(r)}`);
    else if (!t.allowedHosts.includes(routeHost(r)) || r.pattern !== routeHost(r)) p.push(`${where}: route host not allowed for ${t.target}: ${JSON.stringify(r.pattern)}`);
    else if (Object.keys(r).some((k) => k !== "pattern" && k !== "custom_domain")) p.push(`${where}: route has extra keys: ${JSON.stringify(r)}`);
  }
  const hosts = routes.map(routeHost).sort();
  if (!deepEqual(hosts, [...t.allowedHosts].sort())) p.push(`${where}: routes must be exactly ${t.allowedHosts.join(", ")}; got ${hosts.join(", ")}`);
  return p;
}

/** d1_databases with migrations_dir resolved against the config file's folder (relative to the checkout root). */
function normalizeD1(list, configDir) {
  if (!Array.isArray(list)) return list;
  return list.map((d) => (isObject(d) && typeof d.migrations_dir === "string"
    ? { ...d, migrations_dir: posix.normalize(posix.join(configDir, d.migrations_dir)) }
    : d));
}

// ---------------------------------------------------------------- resolve

/** Returns the target row, or throws, unless (staging, refs/heads/develop) or (production, refs/heads/main). */
export function resolveTarget(target, ref) {
  if (!Object.hasOwn(TARGETS, target)) throw new Error(`unknown target "${target}"`);
  const t = TARGETS[target];
  if (ref !== t.ref) throw new Error(`target ${target} may run only on ${t.ref}, not on ${JSON.stringify(ref)}`);
  return t;
}

// ---------------------------------------------------------------- source

/** Problems with the source wrangler.jsonc for one target (A1.2 step 5). [] means it passes. */
export function sourceProblems(target, config) {
  const t = row(target);
  const p = [];
  if (!isObject(config)) return ["wrangler.jsonc is not an object"];
  if (!isObject(config.env) || !deepEqual(Object.keys(config.env).sort(), ["production", "staging"])) {
    return ["wrangler.jsonc: env must have exactly the keys production and staging"];
  }
  const e = config.env[target];
  if (!isObject(e)) return [`env.${target} is missing`];
  const where = `env.${target}`;

  const effectiveName = target === "production" ? e.name : (e.name ?? `${config.name}-${target}`);
  if (target === "staging" && "name" in e) p.push(`${where}: must not set name`);
  if (effectiveName !== t.worker) p.push(`${where}: Worker name is ${JSON.stringify(effectiveName)}, expected ${t.worker}`);

  for (const k of ["build", "main", "alias", "define"]) if (k in e) p.push(`${where}: must not set ${k}`);

  p.push(...routeProblems(where, e.routes, t));
  if (e.workers_dev !== t.workersDev) p.push(`${where}: workers_dev must be ${t.workersDev}`);
  if (e.preview_urls !== false) p.push(`${where}: preview_urls must be false`);

  const v = e.vars;
  if (!isObject(v)) p.push(`${where}: vars missing`);
  else {
    if (v.APP_ENV !== target) p.push(`${where}: vars.APP_ENV must be ${JSON.stringify(target)}`);
    if (v.BETTER_AUTH_URL !== t.site) p.push(`${where}: vars.BETTER_AUTH_URL must be ${t.site}`);
    if (target === "staging") {
      if (typeof v.ACCESS_TEAM_DOMAIN !== "string" || !ACCESS_TEAM_DOMAIN_RE.test(v.ACCESS_TEAM_DOMAIN)) p.push(`${where}: vars.ACCESS_TEAM_DOMAIN must match ${ACCESS_TEAM_DOMAIN_RE}`);
      if (typeof v.ACCESS_AUD !== "string" || v.ACCESS_AUD === "") p.push(`${where}: vars.ACCESS_AUD must be non-empty`);
    } else {
      for (const k of Object.keys(v)) if (k.startsWith("ACCESS_")) p.push(`${where}: vars.${k} must not exist in production`);
    }
  }

  const d1 = e.d1_databases;
  if (!Array.isArray(d1) || d1.length !== 1) p.push(`${where}: exactly one d1_databases entry`);
  else {
    const [d] = d1;
    if (d.database_name !== t.dbName) p.push(`${where}: d1 database_name must be ${t.dbName}`);
    if (d.binding !== "DB") p.push(`${where}: d1 binding must be DB`);
    if (typeof d.migrations_dir !== "string" || posix.normalize(d.migrations_dir) !== "migrations") p.push(`${where}: d1 migrations_dir must resolve to ./migrations`);
    if ("migrations_table" in d || "migrations_pattern" in d) p.push(`${where}: d1 must not set migrations_table or migrations_pattern`);
  }

  const r2 = e.r2_buckets;
  if (!Array.isArray(r2) || r2.length !== 1 || r2[0]?.bucket_name !== t.bucket || r2[0]?.binding !== "IMAGES") {
    p.push(`${where}: r2_buckets must be exactly [{binding IMAGES, bucket_name ${t.bucket}}]`);
  }

  const req = e.secrets?.required;
  if (!Array.isArray(req) || req.length === 0 || !req.every((s) => typeof s === "string" && /^[A-Z0-9_]+$/.test(s))) {
    p.push(`${where}: secrets.required must be a non-empty list of names`);
  }
  return p;
}

// ---------------------------------------------------------------- place

/**
 * Problems with an artifact tree. entries: [{ path: "server/index.js", type: "file" | "dir" | "symlink" | "other" }],
 * paths relative to the artifact root with "/" separators. [] means it may be placed.
 */
export function placeProblems(entries) {
  const p = [];
  const files = new Set();
  for (const { path, type } of entries) {
    const parts = path.split("/");
    if (type === "symlink") { p.push(`symlink refused: ${path}`); continue; }
    if (type !== "file" && type !== "dir") { p.push(`not a file or directory: ${path}`); continue; }
    if (parts.some((s) => s === "" || s === "." || s === "..")) { p.push(`bad path: ${path}`); continue; }
    if (parts[0] !== "server" && parts[0] !== "client") { p.push(`outside server/ and client/: ${path}`); continue; }
    if (parts.length === 1 && type !== "dir") { p.push(`server and client must be directories: ${path}`); continue; }
    if (parts.some((s) => s.startsWith(".")) && path !== "client/.assetsignore") { p.push(`dotfile refused: ${path}`); continue; }
    if (path === "client/_headers" || path === "client/_redirects") { p.push(`refused, the deploy job writes headers itself: ${path}`); continue; }
    if (type === "file") files.add(path);
  }
  if (!files.has("server/wrangler.json")) p.push("server/wrangler.json missing");
  return p;
}

function listTree(root) {
  const out = [];
  const walk = (rel) => {
    for (const name of readdirSync(join(root, rel)).sort()) {
      const r = rel ? `${rel}/${name}` : name;
      const st = lstatSync(join(root, r));
      const type = st.isSymbolicLink() ? "symlink" : st.isDirectory() ? "dir" : st.isFile() ? "file" : "other";
      out.push({ path: r, type });
      if (type === "dir") walk(r);
    }
  };
  walk("");
  return out;
}

/** Checks the artifact and places it in cwd. Returns problems; places nothing unless there are none. */
export function place(target, artifactDir, cwd = process.cwd()) {
  row(target);
  if (!existsSync(artifactDir) || !lstatSync(artifactDir).isDirectory()) return [`artifact directory missing: ${artifactDir}`];
  const entries = listTree(artifactDir);
  const problems = placeProblems(entries);
  if (problems.length) return problems;
  rmSync(join(cwd, "build"), { recursive: true, force: true });
  rmSync(join(cwd, ".wrangler", "deploy"), { recursive: true, force: true });
  for (const { path, type } of entries) {
    const dst = join(cwd, "build", ...path.split("/"));
    if (type === "dir") mkdirSync(dst, { recursive: true });
    else { mkdirSync(dirname(dst), { recursive: true }); copyFileSync(join(artifactDir, ...path.split("/")), dst); }
  }
  mkdirSync(join(cwd, ".wrangler", "deploy"), { recursive: true });
  writeFileSync(join(cwd, ".wrangler", "deploy", "config.json"), JSON.stringify(REDIRECT));
  if (target === "staging") writeFileSync(join(cwd, "build", "client", "_headers"), STAGING_HEADERS);
  return [];
}

// ---------------------------------------------------------------- identity

/** Wrangler config names, in wrangler 4.170.0's search order (findWranglerConfig: json, jsonc, toml, walking up). */
const WRANGLER_CONFIG_NAMES = Object.freeze(["wrangler.json", "wrangler.jsonc", "wrangler.toml"]);

/**
 * Working-directory check (audit B1). Pure.
 * entries: names directly in the working directory. Refused: any `.env*` (wrangler loads .env, .env.local,
 *   .env.<env> and .env.<env>.local unless --env-file is given), wrangler.json and wrangler.toml (wrangler.json is
 *   found before wrangler.jsonc).
 * trackedPaths: `git ls-files` paths. Refused: any path with a node_modules segment (the deploy job runs
 *   ./node_modules/.bin/wrangler and must get it only from the frozen-lockfile install).
 * A missing or non-array field is a problem, so a caller that forgets to read the directory fails closed.
 */
export function workdirProblems(workdir) {
  const p = [];
  const entries = workdir?.entries;
  const tracked = workdir?.trackedPaths;
  if (!Array.isArray(entries)) p.push("working directory entries missing");
  else {
    for (const e of [...entries].sort()) {
      if (e.startsWith(".env")) p.push(`the working directory holds ${e}: wrangler would load it as env`);
      else if (e === "wrangler.json" || e === "wrangler.toml") p.push(`the working directory holds ${e}: only wrangler.jsonc is allowed`);
    }
  }
  if (!Array.isArray(tracked)) p.push("tracked paths missing");
  else if (tracked.some((f) => f.split("/").includes("node_modules"))) p.push("the repository tracks files under node_modules/");
  return p;
}

/**
 * Identity and key check (App. A1.4). Pure.
 * redirect: parsed .wrangler/deploy/config.json, or null when missing
 * built: parsed build/server/wrangler.json
 * source: parsed source wrangler.jsonc (whole file)
 * processEnv: the environment the deploy step runs in
 * parentDirs: [{ path, hasWranglerDeploy, hasWranglerConfig? }] for every parent directory of the working directory
 * headersFile: text of build/client/_headers, or null when missing
 * workdir: { entries, trackedPaths }: names in the working directory and `git ls-files` paths (see workdirProblems); no default, so a caller that omits it fails closed
 * keys: the recorded built-config-keys.json (defaults to the committed file)
 */
export function identityProblems(
  target, redirect, built, source, processEnv, parentDirs, headersFile,
  workdir, keys = loadBuiltConfigKeys(),
) {
  const t = row(target);
  const p = [];

  if (!deepEqual(redirect, REDIRECT)) p.push(`.wrangler/deploy/config.json must be exactly ${JSON.stringify(REDIRECT)}`);
  for (const d of parentDirs) {
    if (d.hasWranglerDeploy) p.push(`a parent directory holds .wrangler/deploy/: ${d.path}`);
    if (d.hasWranglerConfig) p.push(`a parent directory holds a wrangler config file: ${d.path}`);
  }
  if (processEnv.CLOUDFLARE_ENV !== undefined) p.push("CLOUDFLARE_ENV must be unset");
  p.push(...workdirProblems(workdir));

  if (!isObject(built)) return [...p, "build/server/wrangler.json is missing or not an object"];

  if (built.name !== t.worker) p.push(`built name is ${JSON.stringify(built.name)}, expected ${t.worker}`);
  if (built.targetEnvironment !== t.targetEnvironment) p.push(`built targetEnvironment is ${JSON.stringify(built.targetEnvironment)}, expected ${JSON.stringify(t.targetEnvironment)}`);

  const env = source?.env?.[target];
  if (!isObject(env)) p.push(`source env.${target} missing`);
  else {
    for (const k of ["vars", "r2_buckets", "routes", "secrets"]) {
      if (!deepEqual(built[k], env[k])) p.push(`built ${k} differ from source env.${target}.${k}`);
    }
    if (!deepEqual(normalizeD1(built.d1_databases, "build/server"), normalizeD1(env.d1_databases, "."))) {
      p.push(`built d1_databases differ from source env.${target}.d1_databases`);
    }
    for (const k of INHERITED) {
      const want = k in env ? env[k] : source[k];
      if (!deepEqual(built[k], want)) p.push(`built ${k} differs from source`);
    }
  }
  p.push(...routeProblems("built", built.routes, t));
  if (built.workers_dev !== t.workersDev) p.push(`built workers_dev must be ${t.workersDev}`);
  if (built.preview_urls !== false) p.push("built preview_urls must be false");
  if ("env" in built) p.push("built config must have no env key");
  if (isObject(built.vars)) {
    for (const k of FORBIDDEN_BUILT_VARS) if (k in built.vars) p.push(`built vars must not contain ${k}`);
  }

  const allowed = new Set(keys.keys);
  for (const k of Object.keys(built)) if (!allowed.has(k)) p.push(`built key not in built-config-keys.json: ${k}`);
  for (const k of FORBIDDEN_BUILT_KEYS) if (k in built) p.push(`built config must not have ${k}`);
  for (const [k, v] of Object.entries(keys.fixed)) {
    if (!deepEqual(built[k], v)) p.push(`built ${k} must be ${JSON.stringify(v)}`);
  }
  for (const k of ["configPath", "userConfigPath"]) {
    if (k in built && typeof built[k] !== "string") p.push(`built ${k} must be a string when present`);
  }

  // Wrangler resolves main with path.resolve(configDir, main): an absolute path, a drive letter, a backslash or a
  // `..` segment could name a file outside build/server/ even when the joined form looks inside. Refuse them first.
  const mainSafe = typeof built.main === "string" && built.main !== "" && !posix.isAbsolute(built.main)
    && !built.main.includes("\\") && !/^[A-Za-z]:/.test(built.main) && !built.main.split("/").includes("..");
  const mainPath = mainSafe ? posix.normalize(posix.join("build/server", built.main)) : null;
  if (!mainPath || !mainPath.startsWith("build/server/")) p.push("built main must resolve inside build/server/");
  const assetsDir = typeof built.assets?.directory === "string" ? posix.normalize(posix.join("build/server", built.assets.directory)) : null;
  if (assetsDir !== "build/client") p.push("built assets.directory must resolve to build/client");
  if (isObject(built.assets) && Object.keys(built.assets).some((k) => k !== "directory")) p.push("built assets may hold only directory");

  if (target === "staging" && headersFile !== STAGING_HEADERS) p.push("build/client/_headers must equal the staging literal");
  if (target === "production" && headersFile !== null) p.push("build/client/_headers must not exist for production");

  // configPath, userConfigPath, topLevelName, definedEnvironments, dev, jsx_*, python_modules: allowed by the key
  // list and otherwise ignored. The two paths are the build machine's and are never resolved (P47).
  return p;
}

function readJsonOrNull(file) {
  try { return JSON.parse(readFileSync(file, "utf8")); } catch { return null; }
}

/** `git ls-files` of the checkout (the index, so sparse-skipped paths count too). Throws when git fails. */
function gitTrackedPaths() {
  return execFileSync("git", ["ls-files", "-z"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
    .split("\0").filter(Boolean);
}

function parentDirsOf(cwd) {
  const out = [];
  let d = resolvePath(cwd);
  for (;;) {
    const up = dirname(d);
    if (up === d) break;
    d = up;
    out.push({
      path: d,
      hasWranglerDeploy: existsSync(join(d, ".wrangler", "deploy")),
      hasWranglerConfig: WRANGLER_CONFIG_NAMES.some((n) => existsSync(join(d, n))),
    });
  }
  return out;
}

// ---------------------------------------------------------------- secrets, versions

/** JSON array printed by wrangler, with any banner lines before it dropped. */
export function parseWranglerJson(text) {
  const start = text.search(/^[[{]/m);
  if (start < 0) throw new Error("no JSON in wrangler output");
  return JSON.parse(text.slice(start));
}

/** Required secret names missing from `wrangler secret list --format json` output. */
export function missingSecrets(required, listText) {
  const list = parseWranglerJson(listText);
  if (!Array.isArray(list)) throw new Error("secret list is not an array");
  const have = new Set(list.map((s) => s?.name));
  return required.filter((n) => !have.has(n));
}

/** Active version id from `wrangler deployments list --json` output, or null. */
export function activeVersion(listText) {
  try {
    const list = parseWranglerJson(listText);
    if (!Array.isArray(list) || list.length === 0) return null;
    const newest = [...list].sort((a, b) => String(b.created_on).localeCompare(String(a.created_on)))[0];
    const v = newest?.versions?.[0]?.version_id;
    return typeof v === "string" && /^[0-9a-f-]{36}$/.test(v) ? v : null;
  } catch {
    return null;
  }
}

/** The version_id of the single version-upload line in WRANGLER_OUTPUT_FILE_DIRECTORY's files. Throws otherwise. */
export function uploadedVersionId(lines) {
  const ids = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    if (o?.type === "version-upload") ids.push(o.version_id);
  }
  if (ids.length !== 1) throw new Error(`expected one version-upload line, found ${ids.length}`);
  if (typeof ids[0] !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(ids[0])) {
    throw new Error("version_id is not a UUID");
  }
  return ids[0];
}

// ---------------------------------------------------------------- CLI

function readSource() {
  return parseJsonc(readFileSync("wrangler.jsonc", "utf8"));
}

function fail(problems) {
  for (const m of problems) console.error(`::error::${m}`);
  process.exit(1);
}

function main(argv) {
  const [mode, ...args] = argv;
  switch (mode) {
    case "resolve": {
      const t = resolveTarget(args[0], args[1]);
      process.stdout.write([
        `target=${t.target}`, `branch=${t.branch}`, `db_name=${t.dbName}`, `bucket=${t.bucket}`,
        `site=${t.site}`, `allowed_hosts=${t.allowedHosts.join(" ")}`, `worker=${t.worker}`,
      ].join("\n") + "\n");
      return;
    }
    case "source": {
      const p = sourceProblems(args[0], readSource());
      if (p.length) fail(p);
      console.log(`source config ok for ${args[0]}`);
      return;
    }
    case "place": {
      const p = place(args[0], args[1]);
      if (p.length) fail(p);
      console.log(`artifact placed for ${args[0]}`);
      return;
    }
    case "identity": {
      const target = args[0];
      const headersPath = join("build", "client", "_headers");
      const p = identityProblems(
        target,
        readJsonOrNull(join(".wrangler", "deploy", "config.json")),
        readJsonOrNull(join("build", "server", "wrangler.json")),
        readSource(),
        process.env,
        parentDirsOf(process.cwd()),
        existsSync(headersPath) ? readFileSync(headersPath, "utf8") : null,
        { entries: readdirSync("."), trackedPaths: gitTrackedPaths() },
      );
      if (p.length) fail(p);
      console.log(`identity ok: ${TARGETS[target].worker} (${target})`);
      return;
    }
    case "secrets-check": {
      const required = readSource().env?.[args[0]]?.secrets?.required;
      if (!Array.isArray(required)) fail([`env.${args[0]}.secrets.required missing`]);
      const missing = missingSecrets(required, readFileSync(args[1], "utf8"));
      if (missing.length) fail([`secrets missing on the Worker: ${missing.join(", ")}. Nothing was migrated or deployed.`]);
      console.log(`required secrets present: ${required.join(", ")}`);
      return;
    }
    case "prev-version": {
      console.log(activeVersion(readFileSync(args[0], "utf8")) ?? "unknown");
      return;
    }
    case "version-id": {
      const dir = args[0];
      const lines = readdirSync(dir).flatMap((f) => readFileSync(join(dir, f), "utf8").split("\n"));
      console.log(uploadedVersionId(lines));
      return;
    }
    default:
      console.error("usage: wrangler-config-check.mjs resolve|source|place|identity|secrets-check|prev-version|version-id ...");
      process.exit(2);
  }
}

if (process.argv[1] && resolvePath(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(`::error::${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
}

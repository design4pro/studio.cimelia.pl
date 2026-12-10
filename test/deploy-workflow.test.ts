/**
 * T8 (plan docs/plans/studio-staging.md §6.1; App. A2 rules 1 to 11; acceptance A9, A19, A20, A25, A26).
 * Parses every `.github/workflows/*.yml` and `.github/actions/**\/action.yml` and enforces the A2 rules on the
 * real files; then each rule is shown to fire on mutation fixtures (near misses included): small text edits of
 * the real files, each of which must change the text exactly once.
 *
 * Rules that look at shell commands read only the parsed `run:` values (comment lines dropped, `\`-continued
 * lines joined), never step names or YAML comments: step names say "wrangler" too (deployer's note).
 *
 * The YAML reader is the small one below, not a library: `yaml` is not a dependency of this package (pnpm keeps
 * it inside .pnpm/), and the workflows use only block maps and lists, flow lists, `{}`, block scalars and quoted
 * or plain scalars. Anything else (anchors, aliases, tags, several documents, duplicate keys) makes it throw, so a
 * file it cannot read fails the test instead of slipping past a rule.
 *
 * Fixture text holding the `.dev.vars*` pattern is in this file only (written with the Write tool, plan T8).
 */
import { describe, expect, it } from "vitest";
import listLRaw from "../.github/list-l.txt?raw";
import { listLMatches, parseListL } from "../.github/scripts/release-pr-body.mjs";
import packageJsonRaw from "../package.json?raw";
import readmeRaw from "../README.md?raw";

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any

// ------------------------------------------------------------------ YAML (the subset GitHub workflows here use)

export function parseYaml(src: string): unknown {
  const raw = src.replace(/\r\n/g, "\n").split("\n");
  let i = 0;
  const fail = (msg: string): never => {
    throw new Error(`YAML line ${i + 1}: ${msg}`);
  };
  const indentOf = (s: string) => (s.match(/^ */) as RegExpMatchArray)[0].length;
  const isBlank = (s: string) => /^\s*(#.*)?$/.test(s);
  const skip = () => {
    while (i < raw.length && isBlank(raw[i])) i++;
  };
  const isSeqLine = (t: string) => t === "-" || t.startsWith("- ");
  const KEY = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s"'#\-[\]{},&*!|>%@`][^:]*?|-[^\s:][^:]*?)\s*:(?:\s+(.*))?$/;

  function stripComment(s: string) {
    let q: string | null = null;
    for (let k = 0; k < s.length; k++) {
      const c = s[k];
      if (q) {
        if (c === q) q = null;
        continue;
      }
      if ((c === '"' || c === "'") && (k === 0 || /[\s[{,:]/.test(s[k - 1]))) {
        q = c;
        continue;
      }
      if (c === "#" && (k === 0 || /\s/.test(s[k - 1]))) return s.slice(0, k).trimEnd();
    }
    return s.trimEnd();
  }
  function unquote(k: string) {
    if (k.startsWith('"')) return JSON.parse(k);
    if (k.startsWith("'")) return k.slice(1, -1).replace(/''/g, "'");
    return k;
  }
  function splitFlow(s: string) {
    const out: string[] = [];
    let cur = "",
      q: string | null = null,
      depth = 0;
    for (const c of s) {
      if (q) {
        cur += c;
        if (c === q) q = null;
        continue;
      }
      if (c === '"' || c === "'") {
        q = c;
        cur += c;
        continue;
      }
      if (c === "[" || c === "{") depth++;
      if (c === "]" || c === "}") depth--;
      if (c === "," && depth === 0) {
        out.push(cur.trim());
        cur = "";
        continue;
      }
      cur += c;
    }
    if (cur.trim() !== "") out.push(cur.trim());
    return out;
  }
  function scalar(s0: string): unknown {
    const s = s0.trim();
    if (/^[&*!%@`]/.test(s)) fail(`unsupported YAML (anchor, alias, tag or directive): ${s}`);
    if (s.startsWith("[")) {
      if (!s.endsWith("]")) fail(`unterminated flow list: ${s}`);
      return splitFlow(s.slice(1, -1)).map(scalar);
    }
    if (s.startsWith("{")) {
      if (!s.endsWith("}")) fail(`unterminated flow map: ${s}`);
      const o: Record<string, unknown> = {};
      for (const part of splitFlow(s.slice(1, -1))) {
        const m = part.match(KEY);
        if (!m) fail(`bad flow map entry: ${part}`);
        o[unquote((m as RegExpMatchArray)[1])] = scalar((m as RegExpMatchArray)[2] ?? "");
      }
      return o;
    }
    if (s.startsWith('"')) {
      if (!/^"(?:[^"\\]|\\.)*"$/.test(s)) fail(`bad double-quoted scalar: ${s}`);
      return JSON.parse(s);
    }
    if (s.startsWith("'")) {
      if (!/^'(?:[^']|'')*'$/.test(s)) fail(`bad single-quoted scalar: ${s}`);
      return s.slice(1, -1).replace(/''/g, "'");
    }
    if (s === "" || s === "~" || s === "null") return null;
    if (s === "true") return true;
    if (s === "false") return false;
    if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
    if (/:\s/.test(s)) fail(`": " inside a plain scalar: ${s}`);
    return s;
  }
  function blockScalar(header: string, parentIndent: number) {
    const m = header.match(/^([|>])([+-]?)$/);
    if (!m) fail(`unsupported block scalar header: ${header}`);
    const [, style, chomp] = m as RegExpMatchArray;
    const lines: string[] = [];
    let ind = -1;
    while (i < raw.length) {
      const l = raw[i];
      if (l.trim() === "") {
        lines.push("");
        i++;
        continue;
      }
      const li = indentOf(l);
      if (li <= parentIndent) break;
      if (ind < 0) ind = li;
      if (li < ind) fail("block scalar line less indented than its first line");
      lines.push(l.slice(ind));
      i++;
    }
    while (lines.length && lines[lines.length - 1] === "") lines.pop();
    let text = style === "|" ? lines.join("\n") : lines.join("\n").replace(/([^\n])\n(?=[^\n])/g, "$1 ");
    if (chomp === "") text += "\n";
    return text;
  }
  function parseValue(rest: string, parentIndent: number): unknown {
    const r = stripComment(rest).trim();
    if (r === "") {
      skip();
      if (i < raw.length) {
        const li = indentOf(raw[i]);
        const t = raw[i].slice(li);
        if (li > parentIndent) return parseNode(li);
        if (li === parentIndent && isSeqLine(t)) return parseSeq(li);
      }
      return null;
    }
    if (/^[|>]/.test(r)) return blockScalar(r, parentIndent);
    return scalar(r);
  }
  function parseMap(ind: number): Record<string, unknown> {
    const obj: Record<string, unknown> = {};
    for (;;) {
      skip();
      if (i >= raw.length) break;
      const li = indentOf(raw[i]);
      if (li < ind) break;
      if (li > ind) fail("unexpected indent");
      const t = raw[i].slice(ind);
      if (isSeqLine(t)) break;
      if (t.startsWith("---") || t.startsWith("...")) fail("several documents");
      const m = stripComment(t).match(KEY);
      if (!m) fail(`not a "key: value" line: ${t}`);
      const key = unquote((m as RegExpMatchArray)[1]);
      if (Object.hasOwn(obj, key)) fail(`duplicate key ${key}`);
      i++;
      obj[key] = parseValue((m as RegExpMatchArray)[2] ?? "", ind);
    }
    return obj;
  }
  function parseSeq(ind: number): unknown[] {
    const arr: unknown[] = [];
    for (;;) {
      skip();
      if (i >= raw.length) break;
      const li = indentOf(raw[i]);
      if (li < ind) break;
      if (li > ind) fail("unexpected indent in a list");
      const t = raw[i].slice(ind);
      if (!isSeqLine(t)) break;
      const after = t === "-" ? "" : t.slice(2);
      const body = stripComment(after).trim();
      if (body === "") {
        i++;
        arr.push(parseValue("", ind));
        continue;
      }
      if (KEY.test(body) && !/^[[{"']/.test(body)) {
        const ci = ind + 2 + indentOf(after);
        raw[i] = " ".repeat(ci) + after.trimStart();
        arr.push(parseMap(ci));
      } else {
        i++;
        arr.push(/^[|>]/.test(body) ? blockScalar(body, ind) : scalar(body));
      }
    }
    return arr;
  }
  function parseNode(ind: number): unknown {
    skip();
    if (i >= raw.length) return null;
    return isSeqLine(raw[i].slice(ind)) ? parseSeq(ind) : parseMap(ind);
  }
  skip();
  if (i < raw.length && raw[i].startsWith("---")) i++;
  const doc = parseNode(0);
  skip();
  if (i < raw.length) fail(`unparsed line: ${raw[i]}`);
  return doc;
}

describe("parseYaml (the test's own reader)", () => {
  it("reads maps, lists, flow lists, {}, block scalars, quotes, comments", () => {
    const y = [
      "name: x # comment",
      "on:",
      "  push:",
      "    branches: [develop, 'main']",
      "permissions: {}",
      "jobs:",
      "  a:",
      "    steps:",
      "      - uses: o/r@abc # v1",
      "        with:",
      "          n: 24",
      "          f: false",
      '      - name: "q # not a comment"',
      "        run: |",
      "          echo a # kept",
      "          # kept too",
      "",
      "          echo b",
      "      - run: >-",
      "          one",
      "          two",
    ].join("\n");
    expect(parseYaml(y)).toEqual({
      name: "x",
      on: { push: { branches: ["develop", "main"] } },
      permissions: {},
      jobs: {
        a: {
          steps: [
            { uses: "o/r@abc", with: { n: 24, f: false } },
            { name: "q # not a comment", run: "echo a # kept\n# kept too\n\necho b\n" },
            { run: "one two" },
          ],
        },
      },
    });
  });
  it.each([
    ["an anchor", "a: &x 1\nb: *x"],
    ["a duplicate key", "a: 1\na: 2"],
    ["a tag", "a: !!str 1"],
    ["two documents", "a: 1\n---\nb: 2"],
    ["a bad indent", "a:\n  b: 1\n c: 2"],
  ])("throws on %s", (_name, y) => {
    expect(() => parseYaml(y)).toThrow();
  });
});

// ------------------------------------------------------------------ the files

type Files = Record<string, string>; // repo-relative path -> text
const globbed = import.meta.glob(
  ["../.github/workflows/*.{yml,yaml}", "../.github/actions/**/action.{yml,yaml}", "../.github/scripts/*.{mjs,js,cjs}"],
  { query: "?raw", import: "default", eager: true },
) as Record<string, string>;
const LIST_L = ".github/list-l.txt";
const REAL: Files = { "package.json": packageJsonRaw, [LIST_L]: listLRaw };
for (const [k, v] of Object.entries(globbed)) REAL[k.replace(/^\.\.\//, "")] = v;

const DEPLOY = ".github/workflows/deploy.yml";
const CI = ".github/workflows/ci.yml";
const ACTION = ".github/actions/deploy-target/action.yml";
const DOWNLOAD_ARTIFACT = "actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333"; // App. A1, P35
const A1_PERMISSIONS: Record<string, Record<string, string>> = {
  check: { contents: "read" },
  build: { contents: "read" },
  "deploy-staging": { contents: "read" },
  "deploy-production": { contents: "read", actions: "read" },
  "release-pr": { contents: "read", "pull-requests": "write" },
};

const isObj = (v: unknown): v is Record<string, Json> => v !== null && typeof v === "object" && !Array.isArray(v);
const isWorkflow = (p: string) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(p);
const isAction = (p: string) => /^\.github\/actions\/.+\/action\.ya?ml$/.test(p);
const isScript = (p: string) => /^\.github\/scripts\/[^/]+\.(mjs|js|cjs)$/.test(p);
/** A value as text, a map's keys sorted: two YAML maps that differ only in key order compare equal. */
const norm = (o: Json) => (isObj(o) ? JSON.stringify(Object.fromEntries(Object.entries(o).sort())) : JSON.stringify(o));

/** Shell lines of a `run:` value: `\`-continuations joined, blank and comment lines dropped, trimmed. */
function runLines(run: unknown): string[] {
  if (typeof run !== "string") return [];
  return run
    .replace(/\\\n\s*/g, " ")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "" && !l.startsWith("#"));
}
/** A line that runs wrangler (bare, by path, or through a runner); `wrangler-config-check.mjs` is not one. */
const WRANGLER = /(?:^|[\s;&|(])(?:[^\s;&|()'"]*\/)?wrangler(?=\s|$)/;
const WRANGLER_PREFIX = "env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler ";
/**
 * The env flags wrangler reads from one command, as their values ("" when none can be read). Wrangler 4.170.0:
 * `env: { alias: "e", type: "string" }` (wrangler-dist/cli.js :215115); its yargs-parser (short-option-groups on,
 * cli.js :22664-22704) takes `--env x`, `--env=x`, `--e x`, `-e x`, `-e=x`, `-ex` (e, then x as a flag) and a group
 * such as `-ye x` (y, then e). Only the tokens from the wrangler token up to the first shell operator are read, so
 * `env -u …` before it and `| grep -e …` after it are not. `--env-file` and `--environment` are not env flags.
 */
function envFlags(cmd: string): string[] {
  const t = cmd.trim().split(/\s+/);
  const w = t.findIndex((x) => /^(?:[^\s;&|()'"]*\/)?wrangler$/.test(x));
  if (w < 0) return [];
  const end = t.findIndex((x, k) => k > w && /^(\d*>|<|\||&|;|\))/.test(x));
  const args = t.slice(w + 1, end < 0 ? t.length : end);
  const out: string[] = [];
  args.forEach((x, k) => {
    const next = args[k + 1] !== undefined && !args[k + 1].startsWith("-") ? args[k + 1] : "";
    const m = x.match(/^--(?:env|e)(?:=(.*))?$/);
    if (m) {
      out.push(m[1] ?? next);
      return;
    }
    if (!/^-[^-]/.test(x)) return;
    // A short group: letters are flags until "=" or a non-word character, whose rest is the value.
    const s = x.slice(1);
    for (let j = 0; j < s.length; j++) {
      const rest = s.slice(j + 1);
      if (s[j] === "e") out.push(rest === "" ? next : rest.startsWith("=") ? rest.slice(1) : /^\W/.test(rest) ? rest : "");
      if (/^[=\W]/.test(rest)) break;
    }
  });
  return out.map((v) => v.replace(/^(["'])(.*)\1$/, "$2"));
}
/** Rule 12: exactly one --env-file (or --envFile), its value /dev/null, followed by a flag, a shell operator or the end. */
const envFileOk = (l: string) => {
  const ms = [...l.matchAll(/(?:^|\s)--(?:env-file|envFile)(?:=|\s+)(\S+)(?=(?:\s+(\S+))?)/g)]; // next token by lookahead: not consumed, so a second --env-file still counts
  const vals = ms.map((m) => m[1].replace(/^(["'])(.*)\1$/, "$2"));
  const bare = [...l.matchAll(/(?:^|\s)--(?:env-file|envFile)(?=\s*$)/g)].length;
  if (vals.length + bare !== 1 || vals[0] !== "/dev/null") return false;
  const next = ms[0][2];
  return next === undefined || next.startsWith("--") || /^(\d*>|<|\||&|;|\))/.test(next);
};
/** A22: package.json remote migration script -> [D1 database name, --env value]. */
const MIGRATE_SCRIPTS: Record<string, [string, string]> = {
  "db:migrate:remote": ["cimelia-inventory", "production"],
  "db:migrate:staging": ["cimelia-studio-staging", "staging"],
};

/** [path, string] for every string under v. */
function* strings(v: unknown, path = ""): Generator<[string, string]> {
  if (typeof v === "string") yield [path, v];
  else if (Array.isArray(v)) for (let k = 0; k < v.length; k++) yield* strings(v[k], `${path}[${k}]`);
  else if (isObj(v)) for (const [k, x] of Object.entries(v)) yield* strings(x, path ? `${path}.${k}` : k);
}

type Step = { file: string; job: string; index: number; step: Json };
function stepsOf(file: string, doc: Json): Step[] {
  if (isAction(file)) return (doc?.runs?.steps ?? []).map((step: Json, index: number) => ({ file, job: "(action)", index, step }));
  const out: Step[] = [];
  for (const [job, j] of Object.entries<Json>(doc?.jobs ?? {}))
    (j?.steps ?? []).forEach((step: Json, index: number) => out.push({ file, job, index, step }));
  return out;
}
const where = (s: Step) => `${s.file} ${s.job} step ${s.index + 1}${s.step?.name ? ` (${s.step.name})` : ""}`;

/** App. A2 rules 1 to 11. Every problem starts "rule <n>:". [] means the files pass. */
export function lintProblems(files: Files): string[] {
  const p: string[] = [];
  const add = (n: number, msg: string) => p.push(`rule ${n}: ${msg}`);
  const docs: Record<string, Json> = {};
  for (const [f, text] of Object.entries(files)) {
    if (!isWorkflow(f) && !isAction(f)) continue;
    try {
      docs[f] = parseYaml(text);
    } catch (e) {
      add(0, `${f} does not parse: ${(e as Error).message}`);
    }
  }
  const workflows = Object.keys(docs).filter(isWorkflow);
  const actions = Object.keys(docs).filter(isAction);
  const allSteps = [...workflows, ...actions].flatMap((f) => stepsOf(f, docs[f]));
  const deploy = docs[DEPLOY];
  const action = docs[ACTION];
  if (!deploy) add(0, `${DEPLOY} missing`);
  if (!action) add(0, `${ACTION} missing`);

  // 1. One job per environment; literal environments only.
  const envJobs: Record<string, string[]> = {};
  for (const f of workflows) {
    for (const [id, job] of Object.entries<Json>(docs[f]?.jobs ?? {})) {
      if (!isObj(job) || !("environment" in job)) continue;
      const env = job.environment;
      if (JSON.stringify(env).includes("${{")) add(1, `${f} ${id}: an expression in environment`);
      const name = typeof env === "string" ? env : env?.name;
      (envJobs[String(name)] ??= []).push(`${f}#${id}`);
    }
  }
  for (const [name, jobs] of Object.entries(envJobs)) {
    if (name !== "production" && name !== "staging")
      add(1, `environment ${JSON.stringify(name)} (${jobs.join(", ")}) is not production or staging`);
  }
  if (JSON.stringify(envJobs.production ?? []) !== JSON.stringify([`${DEPLOY}#deploy-production`]))
    add(1, `production must be exactly ${DEPLOY} deploy-production, is ${JSON.stringify(envJobs.production ?? [])}`);
  if (JSON.stringify(envJobs.staging ?? []) !== JSON.stringify([`${DEPLOY}#deploy-staging`]))
    add(1, `staging must be exactly ${DEPLOY} deploy-staging, is ${JSON.stringify(envJobs.staging ?? [])}`);

  // 2. Triggers.
  for (const f of workflows) {
    const on = docs[f]?.on;
    const events: string[] = typeof on === "string" ? [on] : Array.isArray(on) ? on.map(String) : isObj(on) ? Object.keys(on) : [];
    if (events.length === 0) add(2, `${f}: no trigger`);
    if (f === DEPLOY) {
      if (JSON.stringify(events) !== '["push"]') add(2, `${f}: triggers must be only push, are ${events.join(", ")}`);
      const push = isObj(on) ? on.push : undefined;
      if (
        !isObj(push) ||
        JSON.stringify(Object.keys(push)) !== '["branches"]' ||
        !Array.isArray(push.branches) ||
        JSON.stringify([...push.branches].sort()) !== '["develop","main"]'
      ) {
        add(2, `${f}: push must be to branches develop and main only`);
      }
    } else if (f === CI) {
      if (JSON.stringify([...events].sort()) !== '["pull_request","workflow_call"]')
        add(2, `${f}: triggers must be pull_request and workflow_call, are ${events.join(", ")}`);
    } else {
      for (const e of events) if (e !== "pull_request" && e !== "workflow_call") add(2, `${f}: trigger ${e} not allowed`);
    }
  }

  // 3. Permissions.
  // checks, statuses and id-token added after the security review (step 10): a check run or commit status can fake
  // the "check" the develop ruleset requires, and id-token mints an OIDC token for a cloud role.
  const writes = (perm: Json) =>
    perm === "write-all" ||
    (isObj(perm) && ["contents", "actions", "deployments", "checks", "statuses", "id-token"].some((k) => perm[k] === "write"));
  // N3 (security re-check): ci.yml is allow-only, a map whose every value is read or none (top level and each job).
  const allowOnly = (perm: Json) => isObj(perm) && Object.values(perm).every((v) => v === "read" || v === "none");
  if (docs[CI]) {
    if (!allowOnly(docs[CI].permissions))
      add(3, `${CI}: top-level permissions must be allow-only (every value read or none), are ${JSON.stringify(docs[CI].permissions)}`);
    for (const [id, job] of Object.entries<Json>(docs[CI].jobs ?? {})) {
      if (isObj(job) && "permissions" in job && !allowOnly(job.permissions))
        add(3, `${CI} ${id}: permissions must be allow-only (every value read or none), are ${JSON.stringify(job.permissions)}`);
    }
  }
  for (const f of workflows) {
    const doc = docs[f];
    if (!isObj(doc) || !("permissions" in doc)) add(3, `${f}: top-level permissions missing`);
    else if (writes(doc.permissions)) add(3, `${f}: top-level permissions write`);
    for (const [id, job] of Object.entries<Json>(doc?.jobs ?? {}))
      if (isObj(job) && writes(job.permissions)) add(3, `${f} ${id}: permissions write`);
  }
  if (deploy) {
    if (JSON.stringify(deploy.permissions) !== "{}") add(3, `${DEPLOY}: top-level permissions must be {}`);
    const ids = Object.keys(deploy.jobs ?? {});
    if (JSON.stringify([...ids].sort()) !== JSON.stringify(Object.keys(A1_PERMISSIONS).sort()))
      add(3, `${DEPLOY}: jobs must be exactly ${Object.keys(A1_PERMISSIONS).join(", ")}`);
    for (const id of ids) {
      const want = A1_PERMISSIONS[id];
      const got = deploy.jobs[id]?.permissions;
      if (!want || norm(got) !== norm(want))
        add(3, `${DEPLOY} ${id}: permissions ${JSON.stringify(got)} differ from App. A1 ${JSON.stringify(want)}`);
    }
  }

  // 4. Order in the action.
  if (action) {
    const steps = stepsOf(ACTION, action);
    const lineIs = (s: Step, re: RegExp) => runLines(s.step?.run).some((l) => WRANGLER.test(l) && re.test(l));
    const uploads = steps.filter((s) => lineIs(s, /\bversions upload\b/));
    const deploys = steps.filter((s) => lineIs(s, /\bversions deploy\b/));
    const applies = steps.filter((s) => lineIs(s, /\bd1 migrations apply\b/));
    if (uploads.length !== 1 || deploys.length !== 1)
      add(4, `the action needs exactly one versions upload and one versions deploy step (${uploads.length}, ${deploys.length})`);
    else {
      const u = uploads[0].index;
      const before = steps[u - 1];
      if (!before || !runLines(before.step?.run).some((l) => /^node \.github\/scripts\/wrangler-config-check\.mjs identity\b/.test(l)))
        add(4, `the step before versions upload is not the identity check: ${before ? where(before) : "none"}`);
      if (deploys[0].index !== u + 1) add(4, `versions deploy is not directly after versions upload: ${where(deploys[0])}`);
      if (applies.length === 0) add(4, "no d1 migrations apply step");
      for (const a of applies) if (a.index > u) add(4, `migrations apply after the upload: ${where(a)}`);
    }
  }

  // 5. Credentials and build.
  for (const s of allSteps.filter((x) => isAction(x.file))) {
    const text = JSON.stringify(s.step);
    const envKeys = Object.keys(isObj(s.step?.env) ? s.step.env : {});
    const holds =
      /inputs\.cloudflare-(api-token|account-id)/.test(text) || envKeys.some((k) => /^CLOUDFLARE_(API_TOKEN|ACCOUNT_ID)$/.test(k));
    if (holds && !runLines(s.step?.run).some((l) => WRANGLER.test(l)))
      add(5, `Cloudflare credentials on a step that runs no wrangler: ${where(s)}`);
  }
  for (const f of workflows) {
    const doc = docs[f];
    for (const [path, v] of strings(doc)) {
      if (!/\bsecrets\./.test(v)) continue;
      const m = path.match(/^jobs\.([^.]+)\.steps\[(\d+)\]\.with\./);
      const step = m ? doc.jobs[m[1]].steps[Number(m[2])] : null;
      if (!step || step.uses !== "./.github/actions/deploy-target")
        add(5, `${f} ${path}: a secret outside the deploy-target step's inputs`);
    }
    for (const [id, job] of Object.entries<Json>(doc?.jobs ?? {})) if (isObj(job) && "secrets" in job) add(5, `${f} ${id}: passes secrets`);
  }
  // CLOUDFLARE_ENV is set only on the two build steps, each matching its if.
  const cfEnvSets: { s: Step | null; at: string; line?: string }[] = [];
  for (const f of [...workflows, ...actions]) {
    for (const [path] of strings(docs[f])) if (/(^|\.)env\.CLOUDFLARE_ENV$/.test(path)) cfEnvSets.push({ s: null, at: `${f} ${path}` });
  }
  for (const s of allSteps)
    for (const l of runLines(s.step?.run))
      if (/(?:^|[\s;&|(])(?:export\s+)?CLOUDFLARE_ENV=/.test(l)) cfEnvSets.push({ s, at: where(s), line: l });
  const okBuild = (target: string, ref: string) =>
    cfEnvSets.filter(
      (c) =>
        c.s &&
        c.s.file === DEPLOY &&
        c.s.job === "build" &&
        c.s.step?.if === `github.ref == '${ref}'` &&
        c.line?.startsWith(`CLOUDFLARE_ENV=${target} `),
    ).length;
  for (const c of cfEnvSets) {
    const good =
      c.s &&
      c.s.file === DEPLOY &&
      c.s.job === "build" &&
      ((c.s.step?.if === "github.ref == 'refs/heads/develop'" && c.line?.startsWith("CLOUDFLARE_ENV=staging ")) ||
        (c.s.step?.if === "github.ref == 'refs/heads/main'" && c.line?.startsWith("CLOUDFLARE_ENV=production ")));
    if (!good) add(5, `CLOUDFLARE_ENV set outside the two build steps (or not matching its if): ${c.at}${c.line ? `: ${c.line}` : ""}`);
  }
  if (okBuild("staging", "refs/heads/develop") !== 1 || okBuild("production", "refs/heads/main") !== 1)
    add(5, "build must set CLOUDFLARE_ENV=staging once (develop) and CLOUDFLARE_ENV=production once (main)");
  const build = deploy?.jobs?.build;
  if (!isObj(build)) add(5, `${DEPLOY}: no build job`);
  else {
    if (/\bsecrets\./.test(JSON.stringify(build))) add(5, "build references secrets");
    if ("environment" in build) add(5, "build has an environment");
  }
  if (action) {
    const pnpmLines = stepsOf(ACTION, action)
      .flatMap((s) => runLines(s.step?.run))
      .filter((l) => /(?:^|[\s;&|(])pnpm(?=\s|$)/.test(l));
    if (pnpmLines.length !== 1) add(5, `the action must run pnpm exactly once (the install), runs it ${pnpmLines.length} times`);
    for (const l of pnpmLines) {
      if (!l.startsWith("pnpm install ")) add(5, `a pnpm command other than install: ${l}`);
      for (const flag of ["--frozen-lockfile", "--ignore-scripts", "--ignore-pnpmfile", "--store-dir"])
        if (!new RegExp(`(^|\\s)${flag}(\\s|=|$)`).test(l)) add(5, `the install lacks ${flag}`);
    }
  }
  for (const s of allSteps.filter((x) => isAction(x.file) || (x.file === DEPLOY && x.job.startsWith("deploy-")))) {
    const uses = String(s.step?.uses ?? "");
    const w = isObj(s.step?.with) ? s.step.with : {};
    if (/^actions\/cache(\/|@)/.test(uses)) add(5, `a cache in a deploy job: ${where(s)}`);
    if (/^actions\/setup-node@/.test(uses) && ("cache" in w || w["package-manager-cache"] !== false))
      add(5, `setup-node in a deploy job must set package-manager-cache: false and no cache: ${where(s)}`);
    if (/^pnpm\/action-setup@/.test(uses) && ("cache" in w || "run_install" in w))
      add(5, `pnpm/action-setup in a deploy job must have no cache and no run_install: ${where(s)}`);
  }

  // 6. Pinning.
  const usesOf: [string, string][] = [];
  for (const f of workflows)
    for (const [id, job] of Object.entries<Json>(docs[f]?.jobs ?? {}))
      if (isObj(job) && typeof job.uses === "string") usesOf.push([`${f} ${id}`, job.uses]);
  for (const s of allSteps) if (s.step?.uses !== undefined) usesOf.push([where(s), String(s.step.uses)]);
  for (const [at, u] of usesOf) {
    if (u.startsWith("docker://")) add(6, `docker ref: ${at}: ${u}`);
    else if (u.startsWith("./")) continue;
    else if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+(\/[A-Za-z0-9._/-]+)?@[0-9a-f]{40}$/.test(u))
      add(6, `not pinned to a 40-hex SHA: ${at}: ${u}`);
    if (u.startsWith("actions/download-artifact@") && u !== DOWNLOAD_ARTIFACT)
      add(6, `download-artifact must be ${DOWNLOAD_ARTIFACT}: ${at}`);
  }

  // 7. Deploy-job code imports only node: modules or sibling files.
  for (const [f, text] of Object.entries(files)) {
    if (!isScript(f)) continue;
    const specs: string[] = [];
    for (const m of text.matchAll(/\bimport\s+(?:[^'"`;()]*?\s+from\s+)?(["'`])([^"'`]+)\1/g)) specs.push(m[2]);
    for (const m of text.matchAll(/\bexport\s+[^'"`;()]*?\s+from\s+(["'`])([^"'`]+)\1/g)) specs.push(m[2]);
    for (const m of text.matchAll(/\b(import|require)\s*\(\s*([^)]*?)\s*\)/g)) {
      const lit = m[2].match(/^(["'`])([^"'`$]+)\1$/);
      if (lit) specs.push(lit[2]);
      else add(7, `${f}: ${m[1]}() of a non-literal: ${m[0]}`);
    }
    for (const s of specs) if (!/^node:[a-z_/]+$/.test(s) && !/^\.\/[A-Za-z0-9._-]+$/.test(s)) add(7, `${f} imports ${s}`);
  }

  // 8. Every wrangler line names exactly one env flag (--env, --env=, -e, -e=: envFlags), none --name or --config;
  //    no deploy script.
  for (const s of allSteps) {
    for (const l of runLines(s.step?.run)) {
      if (!WRANGLER.test(l)) continue;
      const envs = envFlags(l);
      if (envs.length !== 1)
        add(8, `wrangler line must carry exactly one env flag (--env, -e), has ${JSON.stringify(envs)}: ${where(s)}: ${l}`);
      if (/(^|\s)(--name|--config|-c)(\s|=|$)/.test(l)) add(8, `wrangler line with --name or --config: ${where(s)}: ${l}`);
    }
  }
  let pkg: Json = {};
  try {
    pkg = JSON.parse(files["package.json"] ?? "{}");
  } catch {
    add(8, "package.json does not parse");
  }
  const scripts: Record<string, string> = pkg.scripts ?? {};
  if ("deploy" in scripts) add(8, "package.json has a deploy script");
  // A package.json script may name --config only as wrangler.jsonc (security re-check N1: the remote migration
  // scripts carry `--config wrangler.jsonc` so a wrangler.json or wrangler.toml beside it is not read); rule 12
  // checks that it is there exactly once. Workflow lines above still take no --config at all.
  const scriptParts = (cmd: string) => cmd.split(/&&|\|\||;/).map((x) => x.trim());
  const isRemote = (part: string) => /(^|\s)--remote(\s|$)/.test(part);
  for (const [name, cmd] of Object.entries(scripts)) {
    for (const part of scriptParts(String(cmd))) {
      if (!WRANGLER.test(part)) continue;
      if (/(^|\s)(--name|-c)(\s|=|$)/.test(part)) add(8, `package.json ${name}: --name or -c: ${part}`);
      for (const m of part.matchAll(/(?:^|\s)--config(?:=|\s+)(\S+)/g))
        if (m[1] !== "wrangler.jsonc") add(8, `package.json ${name}: --config other than wrangler.jsonc: ${part}`);
      if (/(?:^|\s)--config(?=\s*$)/.test(part)) add(8, `package.json ${name}: --config without a value: ${part}`);
      const remote = /(^|\s)--remote(\s|$)/.test(part) || /\bwrangler\s+(secret|versions|deploy|rollback|deployments)\b/.test(part);
      if (remote && envFlags(part).length !== 1)
        add(
          8,
          `package.json ${name}: a remote wrangler command must carry exactly one env flag (--env, -e), has ${JSON.stringify(envFlags(part))}: ${part}`,
        );
    }
  }
  // A22: each remote migration script applies its own database with exactly one --env, its own target.
  for (const [name, [db, env]] of Object.entries(MIGRATE_SCRIPTS)) {
    const cmd = scripts[name];
    if (typeof cmd !== "string") {
      add(8, `package.json ${name} missing (A22)`);
      continue;
    }
    const t = cmd.trim().split(/\s+/);
    if (t.slice(0, 5).join(" ") !== `wrangler d1 migrations apply ${db}`)
      add(8, `package.json ${name} must start "wrangler d1 migrations apply ${db}" (A22): ${cmd}`);
    const envs = envFlags(cmd); // every form: --env, --env=, -e, -e= (counted together)
    if (envs.length !== 1 || envs[0] !== env)
      add(8, `package.json ${name} must carry exactly one env flag, --env ${env} (A22), has ${JSON.stringify(envs)}`);
  }

  // 9. No pnpm with a token: in the action (and the deploy jobs) only the install, wrangler by its fixed form,
  //    scripts as node .github/scripts/<name>.mjs.
  for (const s of allSteps.filter((x) => isAction(x.file) || (x.file === DEPLOY && x.job.startsWith("deploy-")))) {
    for (const l of runLines(s.step?.run)) {
      if (/(?:^|[\s;&|(])(pnpm\s+(exec|run|dlx|x)|pnpx|npx|npm|yarn|bunx|bun)(?=\s|$)/.test(l))
        add(9, `a package runner: ${where(s)}: ${l}`);
      if (WRANGLER.test(l) && !l.startsWith(WRANGLER_PREFIX))
        add(9, `a wrangler line not starting "${WRANGLER_PREFIX.trim()}": ${where(s)}: ${l}`);
      for (const m of l.matchAll(/(?:^|[\s;&|(])node(?:\s+(\S+)|$)/g)) {
        if (!/^\.github\/scripts\/[a-z0-9-]+\.mjs$/.test(m[1] ?? ""))
          add(9, `node runs something other than .github/scripts/<name>.mjs: ${where(s)}: ${l}`);
      }
    }
  }

  // 10. The secrets-file check sits after both build steps and before both uploads.
  if (isObj(build)) {
    const steps = stepsOf(DEPLOY, { jobs: { build } });
    const builds = steps.filter((s) => runLines(s.step?.run).some((l) => /(^|\s)react-router build$/.test(l))).map((s) => s.index);
    const uploads = steps.filter((s) => /^actions\/upload-artifact@/.test(String(s.step?.uses ?? ""))).map((s) => s.index);
    const checks = steps
      .filter((s) => {
        const ls = runLines(s.step?.run);
        return ls.some((l) => l.includes("find build -name '.dev.vars*'")) && ls.some((l) => /\bexit 1\b/.test(l));
      })
      .map((s) => s.index);
    // A19: build/ and .wrangler/deploy/ are removed before the build steps (the place step clears them before placing).
    const cleans = steps
      .filter((s) =>
        runLines(s.step?.run).some((l) => {
          const t = l.split(/\s+/);
          return t[0] === "rm" && t[1] === "-rf" && t.includes("build") && t.includes(".wrangler/deploy");
        }),
      )
      .map((s) => s.index);
    if (!cleans.some((c) => builds.length > 0 && c < Math.min(...builds)))
      add(10, "no step removes build and .wrangler/deploy (rm -rf build .wrangler/deploy) before the build steps (A19)");
    if (builds.length !== 2 || uploads.length !== 2)
      add(10, `build needs two build steps and two uploads (${builds.length}, ${uploads.length})`);
    if (!checks.some((c) => c > Math.max(...builds) && c < Math.min(...uploads)))
      add(10, "no secrets-file check (find build -name '.dev.vars*', exit 1) after both build steps and before both uploads");
  }

  // 11. Repo by context.
  for (const f of [...workflows, ...actions]) {
    if (/design4pro\//i.test(files[f])) add(11, `${f} names the repo literally (design4pro/…)`);
    for (const [path, v] of strings(docs[f])) {
      if (/(^|\.)env\.(REPO|GH_REPO)$/.test(path) && v !== "${{ github.repository }}")
        add(11, `${f} ${path} must be \${{ github.repository }}`);
    }
  }
  for (const s of allSteps) {
    for (const l of runLines(s.step?.run)) {
      for (const m of l.matchAll(/\brepos\/(\S*)/g)) {
        if (!/^(\$REPO\b|\$\{REPO\}|\$GITHUB_REPOSITORY\b|\$\{GITHUB_REPOSITORY\}|\$\{\{ github\.repository \}\})/.test(m[1]))
          add(11, `an API path not built from github.repository: ${where(s)}: ${l}`);
      }
    }
  }
  // 12. (Security review B1.) Every wrangler line reads no dotenv file: exactly one --env-file, and its value is
  //     /dev/null. Wrangler 4.170.0 loads .env, .env.local, .env.<env> and .env.<env>.local from the cwd unless
  //     --env-file is given, and a value there (CLOUDFLARE_API_BASE_URL) wins over an unset process variable
  //     (wrangler-dist/cli.js getDefaultEnvFiles, loadDotEnv; the global check around :215158). The option is a yargs
  //     array, so a second --env-file (or its camel-case alias --envFile) adds a file: counted too.
  //     (Security re-check.) The token after /dev/null is a flag (--x), a shell operator (redirect, pipe, ;, &, ))
  //     or the end of the command: a yargs array option also takes the positionals after it, so
  //     `--env-file /dev/null staging.vars` loads staging.vars.
  //     N1: the same holds for every package.json script part with --remote, which also needs exactly one
  //     --config wrangler.jsonc.
  //     envFileOk is defined at module level (the README check uses it too).
  for (const s of allSteps) {
    for (const l of runLines(s.step?.run)) {
      if (!WRANGLER.test(l)) continue;
      if (!envFileOk(l))
        add(12, `wrangler line must carry exactly one --env-file /dev/null, followed by a flag or the end: ${where(s)}: ${l}`);
    }
  }
  for (const [name, cmd] of Object.entries(scripts)) {
    for (const part of scriptParts(String(cmd))) {
      if (!WRANGLER.test(part) || !isRemote(part)) continue;
      if (!envFileOk(part))
        add(
          12,
          `package.json ${name}: a --remote command must carry exactly one --env-file /dev/null, followed by a flag or the end: ${part}`,
        );
      const configs = [...part.matchAll(/(?:^|\s)--config(?:=|\s+)(\S+)/g)].map((m) => m[1]);
      if (configs.length !== 1 || configs[0] !== "wrangler.jsonc")
        add(12, `package.json ${name}: a --remote command must carry exactly one --config wrangler.jsonc: ${part}`);
    }
  }

  // 13. (Security review B1.) The deploy jobs check out only pipeline paths: one actions/checkout, non-cone sparse,
  //     every pattern a literal anchored path that list L covers, none naming a dotenv file, wrangler.json or
  //     wrangler.toml, and the paths the action needs present. No step undoes the sparse checkout.
  const listL = parseListL(files[LIST_L] ?? "");
  const NEEDED = ["/.github/", "/wrangler.jsonc", "/package.json", "/pnpm-lock.yaml", "/migrations/"];
  if (deploy) {
    for (const id of ["deploy-staging", "deploy-production"]) {
      const steps: Json[] = deploy.jobs?.[id]?.steps ?? [];
      const cos = steps.filter((s) => /^actions\/checkout@/.test(String(s?.uses ?? "")));
      if (cos.length !== 1) {
        add(13, `${DEPLOY} ${id}: needs exactly one actions/checkout step, has ${cos.length}`);
        continue;
      }
      const w = isObj(cos[0].with) ? cos[0].with : {};
      if (w["sparse-checkout-cone-mode"] !== false)
        add(13, `${DEPLOY} ${id}: sparse-checkout-cone-mode must be false (cone mode always checks out root files)`);
      const pats =
        typeof w["sparse-checkout"] === "string"
          ? w["sparse-checkout"]
              .split("\n")
              .map((x: string) => x.trim())
              .filter(Boolean)
          : [];
      if (pats.length === 0) add(13, `${DEPLOY} ${id}: no sparse-checkout list`);
      for (const pat of pats) {
        if (!/^\/[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*\/?$/.test(pat)) {
          add(13, `${DEPLOY} ${id}: sparse pattern is not a literal anchored path: ${pat}`);
          continue;
        }
        const segs = pat.replace(/^\/|\/$/g, "").split("/");
        const last = segs[segs.length - 1];
        if (segs.some((g) => g.startsWith(".env")) || last === "wrangler.json" || last === "wrangler.toml")
          add(13, `${DEPLOY} ${id}: sparse pattern names a dotenv file or a second wrangler config: ${pat}`);
        const sample = pat.endsWith("/") ? `${pat.slice(1)}x` : pat.slice(1);
        if (listLMatches([sample], listL).length === 0) add(13, `${DEPLOY} ${id}: sparse pattern outside list L: ${pat}`);
      }
      for (const need of NEEDED) if (!pats.includes(need)) add(13, `${DEPLOY} ${id}: sparse-checkout lacks ${need}`);
      if (steps.findIndex((s) => s?.uses === "./.github/actions/deploy-target") < steps.indexOf(cos[0]))
        add(13, `${DEPLOY} ${id}: deploy-target runs before the checkout`);
    }
  }
  for (const s of allSteps.filter((x) => isAction(x.file) || (x.file === DEPLOY && x.job.startsWith("deploy-")))) {
    for (const l of runLines(s.step?.run)) {
      if (/(?:^|[\s;&|(])git\s+(sparse-checkout|checkout|switch|restore|reset|read-tree|worktree)(?=\s|$)/.test(l))
        add(13, `a git command that can undo the sparse checkout: ${where(s)}: ${l}`);
    }
  }
  return p;
}

// ------------------------------------------------------------------ the real files

describe("App. A2 on the real files", () => {
  it("finds the workflows, the action and the scripts", () => {
    expect(Object.keys(REAL).sort()).toEqual(
      expect.arrayContaining([DEPLOY, CI, ACTION, ".github/scripts/wrangler-config-check.mjs", ".github/scripts/smoke.mjs"]),
    );
  });

  it("deploy.yml, ci.yml, deploy-target and the scripts break no rule", () => {
    expect(lintProblems(REAL)).toEqual([]);
  });

  it("the parsed files hold what the rules assume (the reader saw the real structure)", () => {
    const deploy = parseYaml(REAL[DEPLOY]) as Json;
    expect(Object.keys(deploy.jobs)).toEqual(["check", "build", "deploy-staging", "deploy-production", "release-pr"]);
    expect(deploy.jobs["deploy-staging"].environment).toEqual({ name: "staging", url: "https://preview-studio.cimelia.pl" });
    expect(deploy.jobs.build.steps.find((s: Json) => s.name === "secrets-file check").run).toContain("find build -name '.dev.vars*'");
    const action = parseYaml(REAL[ACTION]) as Json;
    const names = action.runs.steps.map((s: Json) => s.name);
    expect(names.indexOf("wrangler versions upload") - names.indexOf("identity check before upload")).toBe(1);
    expect(runLines(action.runs.steps.find((s: Json) => s.name === "wrangler versions upload").run)).toEqual([
      'rm -rf "$WRANGLER_OUTPUT_FILE_DIRECTORY" && mkdir -p "$WRANGLER_OUTPUT_FILE_DIRECTORY"',
      'env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler versions upload --env "$TARGET" --env-file /dev/null --message "$GITHUB_SHA"',
      'id=$(env -u CLOUDFLARE_API_TOKEN -u CLOUDFLARE_ACCOUNT_ID node .github/scripts/wrangler-config-check.mjs version-id "$WRANGLER_OUTPUT_FILE_DIRECTORY")',
      'echo "version-id=$id" >> "$GITHUB_OUTPUT"',
    ]);
    const ci = parseYaml(REAL[CI]) as Json;
    expect(Object.keys(ci.jobs)).toEqual(["test", "e2e", "check"]);
  });

  it("ci.yml's test job and each e2e shard have room on the 2-vCPU runner", () => {
    // Runs 48138144828, 48134356591, 48134091261 and 48138130033 (2026-12-08): the test job took 7.5 to 10.3 minutes,
    // the unsharded e2e job 16.9 to 20.3. The 12 is a limit per shard, not for the whole suite: the four shards of run
    // 48149475508 (2026-12-08) took 5.7, 6.9 (with one failed test and its retry), 5.7 and 6.2 minutes.
    const ci = parseYaml(REAL[CI]) as Json;
    expect(ci.jobs.test["timeout-minutes"]).toBeGreaterThanOrEqual(20);
    expect(ci.jobs.e2e["timeout-minutes"]).toBeGreaterThanOrEqual(12);
  });

  it("ci.yml runs the unit checks and the e2e as separate jobs that wait for nothing, so they run in parallel", () => {
    const ci = parseYaml(REAL[CI]) as Json;
    const commands = (id: string) => ci.jobs[id].steps.flatMap((s: Json) => runLines(s.run));
    // The last two are the Bead 3D budget (#181): they come after `pnpm test`, because the build redirects wrangler's config.
    // The lines between lint and typecheck fail the job when Biome reports more warnings than the baseline.
    expect(commands("test")).toEqual([
      "pnpm install --frozen-lockfile",
      "pnpm lint",
      "BASELINE=132",
      "summary=$(pnpm exec biome check . --reporter=summary 2>&1)",
      "count=$(sed -nE 's/^Found ([0-9]+) warnings?\\.$/\\1/p' <<< \"$summary\")",
      'if [ -z "$count" ] && grep -qE \'^Checked [1-9][0-9]* files? in \' <<< "$summary"; then',
      "count=0",
      "fi",
      'if [ -z "$count" ] || [ "$count" -gt "$BASELINE" ]; then',
      'echo "::error::Biome warnings: ${count:-unknown}, baseline $BASELINE"',
      "exit 1",
      "fi",
      "pnpm typecheck",
      "pnpm test",
      "pnpm build",
      "node scripts/check-bead-3d-budget.mjs",
    ]);
    // The third line is the sharded run: e2eShardProblems holds its exact text.
    expect(commands("e2e")).toEqual([
      "pnpm install --frozen-lockfile",
      "pnpm exec playwright install --with-deps chromium",
      expect.any(String),
    ]);
    for (const id of ["test", "e2e"]) {
      expect(ci.jobs[id]).not.toHaveProperty("needs");
      expect(ci.jobs[id]).not.toHaveProperty("if");
      const checkout = ci.jobs[id].steps.find((s: Json) => String(s.uses).startsWith("actions/checkout@"));
      expect(checkout.with).toEqual({ "persist-credentials": false });
    }
    const upload = ci.jobs.e2e.steps.find((s: Json) => String(s.uses).startsWith("actions/upload-artifact@"));
    expect(upload.if).toBe("failure()");
  });
});

// ------------------------------------------------------------------ mutation fixtures

/** Replaces `from` with `to` in one file; throws unless `from` occurs exactly once (no silent no-op fixture). */
function mutate(file: string, from: string, to: string, base: Files = REAL): Files {
  const text = base[file];
  if (text === undefined) throw new Error(`no file ${file}`);
  const n = text.split(from).length - 1;
  if (n !== 1) throw new Error(`fixture anchor occurs ${n} times in ${file}: ${JSON.stringify(from.slice(0, 80))}`);
  return { ...base, [file]: text.replace(from, () => to) };
}
const withFile = (file: string, text: string, base: Files = REAL): Files => ({ ...base, [file]: text });
/** The build job's clean step in deploy.yml, with the blank line after it. */
const CLEAN_STEP = "      - name: clean\n        run: rm -rf build .wrangler/deploy\n\n";
const removeBlock = (file: string, startMarker: string, endMarker: string, base: Files = REAL) => {
  const text = base[file];
  const a = text.indexOf(startMarker);
  const b = text.indexOf(endMarker, a);
  if (a < 0 || b < 0 || text.indexOf(startMarker, a + 1) >= 0) throw new Error(`bad block markers in ${file}`);
  return { files: { ...base, [file]: text.slice(0, a) + text.slice(b) }, block: text.slice(a, b) };
};

/** Rewrites the one line of `file` matching `re`; throws unless exactly one line matches or the line is unchanged. */
function mutateLine(file: string, re: RegExp, edit: (line: string) => string, base: Files = REAL): Files {
  const lines = base[file].split("\n");
  const hits = lines.map((l, k) => (re.test(l) ? k : -1)).filter((k) => k >= 0);
  if (hits.length !== 1) throw new Error(`fixture line ${re} matches ${hits.length} lines in ${file}`);
  const next = edit(lines[hits[0]]);
  if (next === lines[hits[0]]) throw new Error(`fixture edit left the line unchanged: ${lines[hits[0]].trim()}`);
  lines[hits[0]] = next;
  return { ...base, [file]: lines.join("\n") };
}
/**
 * Applies `re` -> `to` once inside one job of a workflow (deploy.yml unless `file` says otherwise), from "  <job>:" to
 * the next 2-space key; exactly one match.
 */
function mutateInJob(job: string, re: RegExp, to: string, file: string = DEPLOY, base: Files = REAL): Files {
  const text = base[file];
  const a = text.indexOf(`\n  ${job}:\n`);
  if (a < 0) throw new Error(`no job ${job}`);
  const rest = text.slice(a + 1).search(/\n {2}[A-Za-z0-9_-]+:\n/);
  const b = rest < 0 ? text.length : a + 1 + rest;
  const slice = text.slice(a, b);
  const n = slice.match(new RegExp(re.source, `${re.flags.replace("g", "")}g`))?.length ?? 0;
  if (n !== 1) throw new Error(`fixture ${re} matches ${n} times in ${job}`);
  return { ...base, [file]: text.slice(0, a) + slice.replace(re, to) + text.slice(b) };
}
const UPLOAD_LINE = /\.bin\/wrangler .*versions upload/;
const SECRET_LIST_LINE = /\.bin\/wrangler .*secret list/;
const DEPLOY_LINE = /\.bin\/wrangler .*versions deploy/;
const DROP_ENV_FILE = (l: string) => l.replace(/\s--env-file(?:=|\s+)\S+/, "");

const CHECK_START = "      - name: secrets-file check\n";
const UPLOAD_STAGING = "      - name: upload build-staging\n";
const SOURCE_CHECK_ENV =
  "    - name: source config check\n      if: steps.stale.outputs.skip == 'false'\n      shell: bash\n      env:\n        TARGET: ${{ steps.resolve.outputs.target }}\n";
const IDENTITY_ENV =
  "    - name: identity check\n      if: steps.stale.outputs.skip == 'false'\n      shell: bash\n      env:\n        TARGET: ${{ steps.resolve.outputs.target }}\n";

const MUTATIONS: [number, string, () => Files][] = [
  // 1
  [
    1,
    "a second environment: production job (release-pr)",
    () => mutate(DEPLOY, "  release-pr:\n    name: release-pr\n", "  release-pr:\n    name: release-pr\n    environment: production\n"),
  ],
  [
    1,
    "environment: ${{ 'production' }}",
    () =>
      mutate(
        DEPLOY,
        "      name: production\n      url: https://studio.cimelia.pl",
        "      name: ${{ 'production' }}\n      url: https://studio.cimelia.pl",
      ),
  ],
  [
    1,
    "near miss: an expression only in the environment url",
    () => mutate(DEPLOY, "      url: https://preview-studio.cimelia.pl", "      url: ${{ steps.deploy.outputs.url }}"),
  ],
  [
    1,
    "an environment: staging job in ci.yml",
    () => mutate(CI, "  check:\n    runs-on: ubuntu-latest\n", "  check:\n    environment: staging\n    runs-on: ubuntu-latest\n"),
  ],
  [
    1,
    "near miss: environment Production (capital P)",
    () =>
      mutate(
        DEPLOY,
        "      name: production\n      url: https://studio.cimelia.pl",
        "      name: Production\n      url: https://studio.cimelia.pl",
      ),
  ],
  // 2
  [2, "workflow_dispatch on deploy.yml", () => mutate(DEPLOY, "on:\n  push:\n", "on:\n  workflow_dispatch:\n  push:\n")],
  [
    2,
    "near miss: pull_request_target instead of pull_request in ci.yml",
    () => mutate(CI, "  pull_request:\n  workflow_call:\n", "  pull_request_target:\n  workflow_call:\n"),
  ],
  [
    2,
    "near miss: deploy.yml pushes to mainx too",
    () => mutate(DEPLOY, "    branches: [develop, main]\n", "    branches: [develop, main, mainx]\n"),
  ],
  [
    2,
    "deploy.yml push with tags",
    () => mutate(DEPLOY, "    branches: [develop, main]\n", "    branches: [develop, main]\n    tags: ['v*']\n"),
  ],
  [2, "push added to ci.yml", () => mutate(CI, "  pull_request:\n  workflow_call:\n", "  pull_request:\n  workflow_call:\n  push:\n")],
  [
    2,
    "a new workflow on schedule",
    () => withFile(".github/workflows/nightly.yml", "on:\n  schedule:\n    - cron: '0 3 * * *'\npermissions: {}\njobs: {}\n"),
  ],
  [
    2,
    "a new workflow on workflow_run",
    () => withFile(".github/workflows/after.yml", "on:\n  workflow_run:\n    workflows: [CI]\npermissions: {}\njobs: {}\n"),
  ],
  // 3
  [
    3,
    "contents: write on release-pr",
    () => mutate(DEPLOY, "      contents: read\n      pull-requests: write", "      contents: write\n      pull-requests: write"),
  ],
  [3, "top-level permissions missing in deploy.yml", () => mutate(DEPLOY, "permissions: {}\n", "")],
  [3, "top-level permissions missing in ci.yml", () => mutate(CI, "permissions:\n  contents: read\n", "")],
  [3, "write-all at the top of ci.yml", () => mutate(CI, "permissions:\n  contents: read\n", "permissions: write-all\n")],
  [
    3,
    "near miss: actions: write instead of read on deploy-production",
    () => mutate(DEPLOY, "      contents: read\n      actions: read", "      contents: read\n      actions: write"),
  ],
  [
    3,
    "deployments: write on deploy-staging",
    () =>
      mutate(
        DEPLOY,
        '    permissions:\n      contents: read\n    env:\n      WRANGLER_SEND_METRICS: "false"\n    outputs:',
        '    permissions:\n      contents: read\n      deployments: write\n    env:\n      WRANGLER_SEND_METRICS: "false"\n    outputs:',
      ),
  ],
  [
    3,
    "near miss: id-token: write on build (not in the A1 table)",
    () =>
      mutate(
        DEPLOY,
        "    timeout-minutes: 20\n    permissions:\n      contents: read\n    steps:",
        "    timeout-minutes: 20\n    permissions:\n      contents: read\n      id-token: write\n    steps:",
      ),
  ],
  // 4
  [
    4,
    "a step between the identity check and the upload",
    () => mutate(ACTION, "    # 13. Upload.", "    - name: between\n      shell: bash\n      run: echo hi\n\n    # 13. Upload."),
  ],
  [
    4,
    "a step between the upload and the deploy",
    () =>
      mutate(
        ACTION,
        "    # 14. Deploy that version",
        "    - name: between\n      shell: bash\n      run: echo hi\n\n    # 14. Deploy that version",
      ),
  ],
  [
    4,
    "no migrations apply before the upload",
    () =>
      mutate(
        ACTION,
        'wrangler d1 migrations apply "$DB_NAME" --remote --env "$TARGET"',
        'wrangler d1 migrations list "$DB_NAME" --remote --env "$TARGET"',
      ),
  ],
  // 5
  [5, "CLOUDFLARE_ENV on a deploy step", () => mutate(ACTION, SOURCE_CHECK_ENV, `${SOURCE_CHECK_ENV}        CLOUDFLARE_ENV: staging\n`)],
  [
    5,
    "near miss: CLOUDFLARE_ENV=staging on the build step that runs on main",
    () =>
      mutate(
        DEPLOY,
        "      - name: build staging\n        if: github.ref == 'refs/heads/develop'",
        "      - name: build staging\n        if: github.ref == 'refs/heads/main'",
      ),
  ],
  [
    5,
    "CLOUDFLARE_ENV exported in a deploy run line",
    () =>
      mutate(
        ACTION,
        'run: node .github/scripts/wrangler-config-check.mjs source "$TARGET"',
        'run: export CLOUDFLARE_ENV=staging; node .github/scripts/wrangler-config-check.mjs source "$TARGET"',
      ),
  ],
  [5, "--ignore-scripts missing from the install", () => mutate(ACTION, "--ignore-scripts ", "")],
  [5, "near miss: --ignore-pnpmfile missing", () => mutate(ACTION, "--ignore-pnpmfile ", "")],
  [5, "a cache on the deploy setup-node", () => mutate(ACTION, "package-manager-cache: false", "cache: pnpm")],
  [5, "near miss: package-manager-cache left at its default", () => mutate(ACTION, "        package-manager-cache: false\n", "")],
  [
    5,
    "the token on a step that runs no wrangler (identity check)",
    () => mutate(ACTION, IDENTITY_ENV, `${IDENTITY_ENV}        CLOUDFLARE_API_TOKEN: \${{ inputs.cloudflare-api-token }}\n`),
  ],
  [
    5,
    "a secret in the build job",
    () =>
      mutate(
        DEPLOY,
        "      - name: install\n        run: pnpm install --frozen-lockfile\n",
        "      - name: install\n        env:\n          T: ${{ secrets.CLOUDFLARE_API_TOKEN }}\n        run: pnpm install --frozen-lockfile\n",
      ),
  ],
  [
    5,
    "near miss: a secret in the deploy-staging job env (not the action's inputs)",
    () =>
      mutate(
        DEPLOY,
        '      WRANGLER_SEND_METRICS: "false"\n    outputs:',
        '      WRANGLER_SEND_METRICS: "false"\n      CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}\n    outputs:',
      ),
  ],
  [
    5,
    "an environment on the build job",
    () => mutate(DEPLOY, "  build:\n    name: build\n", "  build:\n    name: build\n    environment: staging-build\n"),
  ],
  // 6
  [
    6,
    "a tag-pinned action in a workflow",
    () => mutateInJob("test", /actions\/checkout@[0-9a-f]{40} # v7\.0\.1/, "actions/checkout@v7.0.1", CI),
  ],
  [
    6,
    "a tag-pinned action nested in action.yml",
    () => mutate(ACTION, "actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0", "actions/setup-node@v7.2.0"),
  ],
  [
    6,
    "near miss: a 39-hex SHA",
    () =>
      mutate(
        ACTION,
        "pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115",
        "pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d76211",
      ),
  ],
  [
    6,
    "a docker:// ref",
    () =>
      mutate(
        DEPLOY,
        "      - name: clean\n        run: rm -rf build .wrangler/deploy\n",
        "      - name: clean\n        run: rm -rf build .wrangler/deploy\n\n      - uses: docker://alpine:3.20\n",
      ),
  ],
  [
    6,
    "near miss: download-artifact on another (valid) SHA",
    () => mutate(ACTION, DOWNLOAD_ARTIFACT, "actions/download-artifact@0000000000000000000000000000000000000000"),
  ],
  // 7
  [
    7,
    "an .mjs importing a package",
    () =>
      mutate(
        ".github/scripts/smoke.mjs",
        'import { TARGETS } from "./wrangler-config-check.mjs";',
        'import { TARGETS } from "./wrangler-config-check.mjs";\nimport YAML from "yaml";',
      ),
  ],
  [
    7,
    "near miss: a bare built-in (fs, not node:fs)",
    () => mutate(".github/scripts/release-pr-body.mjs", 'import { readFileSync } from "node:fs";', 'import { readFileSync } from "fs";'),
  ],
  [
    7,
    "near miss: a file one folder up, not a sibling",
    () => mutate(".github/scripts/smoke.mjs", 'from "./wrangler-config-check.mjs"', 'from "../scripts/wrangler-config-check.mjs"'),
  ],
  [
    7,
    "a dynamic import of a computed name",
    () =>
      mutate(
        ".github/scripts/pending-migrations.mjs",
        'import { readFileSync } from "node:fs";',
        'import { readFileSync } from "node:fs";\nawait import(process.env.X);',
      ),
  ],
  [
    7,
    "a side-effect import of a package",
    () =>
      mutate(
        ".github/scripts/staged-gate.mjs",
        'import { execFileSync } from "node:child_process";',
        'import { execFileSync } from "node:child_process";\nimport "undici";',
      ),
  ],
  // 8
  [
    8,
    "--name on a wrangler line",
    () => mutate(ACTION, '--yes --message "$GITHUB_SHA"', '--yes --message "$GITHUB_SHA" --name cimelia-inventory'),
  ],
  [
    8,
    "--config on a wrangler line",
    () =>
      mutate(
        ACTION,
        'wrangler secret list --env "$TARGET" --env-file /dev/null --format json',
        'wrangler secret list --env "$TARGET" --env-file /dev/null --format json --config wrangler.jsonc',
      ),
  ],
  [
    8,
    "a wrangler line without --env",
    () => mutate(ACTION, 'migrations apply "$DB_NAME" --remote --env "$TARGET"', 'migrations apply "$DB_NAME" --remote'),
  ],
  [
    8,
    "near miss: --env-file instead of --env",
    () =>
      mutate(ACTION, 'migrations apply "$DB_NAME" --remote --env "$TARGET"', 'migrations apply "$DB_NAME" --remote --env-file "$TARGET"'),
  ],
  [
    8,
    "a deploy script in package.json",
    () => mutate("package.json", '"test": "vitest run",', '"test": "vitest run",\n\t\t"deploy": "wrangler deploy --env production",'),
  ],
  [8, "near miss: a remote package.json migration without --env", () => mutate("package.json", "--remote --env staging", "--remote")],
  // 9
  [
    9,
    "pnpm exec wrangler in the action",
    () => mutate(ACTION, "env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler secret list", "pnpm exec wrangler secret list"),
  ],
  [
    9,
    "pnpm run x in the action",
    () =>
      mutate(
        ACTION,
        'run: node .github/scripts/wrangler-config-check.mjs source "$TARGET"',
        'run: pnpm run x && node .github/scripts/wrangler-config-check.mjs source "$TARGET"',
      ),
  ],
  [
    9,
    "npx in the action",
    () => mutate(ACTION, "env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler deployments list", "npx wrangler deployments list"),
  ],
  [
    9,
    "a wrangler line without env -u CLOUDFLARE_ENV",
    () =>
      mutate(
        ACTION,
        "env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler deployments list",
        "./node_modules/.bin/wrangler deployments list",
      ),
  ],
  [
    9,
    "near miss: env -u CLOUDFLARE_ENVX",
    () =>
      mutate(
        ACTION,
        "env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler deployments list",
        "env -u CLOUDFLARE_ENVX ./node_modules/.bin/wrangler deployments list",
      ),
  ],
  [
    9,
    "near miss: node running a script outside .github/scripts",
    () =>
      mutate(
        ACTION,
        'run: node .github/scripts/wrangler-config-check.mjs source "$TARGET"',
        'run: node scripts/check.mjs source "$TARGET"',
      ),
  ],
  [
    9,
    "node -e in the action",
    () =>
      mutate(
        ACTION,
        'run: node .github/scripts/wrangler-config-check.mjs source "$TARGET"',
        'run: node -e "1" && node .github/scripts/wrangler-config-check.mjs source "$TARGET"',
      ),
  ],
  // 10
  [10, "the .dev.vars* check missing", () => removeBlock(DEPLOY, CHECK_START, UPLOAD_STAGING).files],
  [
    10,
    "the .dev.vars* check after the uploads",
    () => {
      const { files, block } = removeBlock(DEPLOY, CHECK_START, UPLOAD_STAGING);
      return mutate(DEPLOY, "  deploy-staging:\n", `${block}  deploy-staging:\n`, files);
    },
  ],
  [
    10,
    "the .dev.vars* check before the build steps",
    () => {
      const { files, block } = removeBlock(DEPLOY, CHECK_START, UPLOAD_STAGING);
      return mutate(DEPLOY, "      - name: build staging\n", `${block}      - name: build staging\n`, files);
    },
  ],
  [
    10,
    "near miss: the check searches dist/, not build/",
    () => mutate(DEPLOY, "find build -name '.dev.vars*'", "find dist -name '.dev.vars*'"),
  ],
  [
    10,
    "near miss: the check never fails (no exit 1)",
    () => mutate(DEPLOY, 'nothing is uploaded"; exit 1; fi', 'nothing is uploaded"; fi'),
  ],
  // 11
  [
    11,
    "a literal design4pro/… repo name in GH_REPO",
    () => mutate(DEPLOY, "GH_REPO: ${{ github.repository }}", "GH_REPO: design4pro/studio.cimelia.pl"),
  ],
  [
    11,
    "a literal repo in an API path",
    () => mutate(ACTION, 'gh api "repos/$REPO/commits/$BRANCH"', 'gh api "repos/design4pro/studio.cimelia.pl/commits/$BRANCH"'),
  ],
  [
    11,
    "near miss: an API path from another variable",
    () => mutate(ACTION, 'gh api "repos/$REPO/commits/$BRANCH"', 'gh api "repos/$OWNER/studio.cimelia.pl/commits/$BRANCH"'),
  ],
  [
    11,
    "near miss: REPO env set from github.repository_owner",
    () =>
      mutate(
        ACTION,
        "        REPO: ${{ github.repository }}\n        BRANCH:",
        "        REPO: ${{ github.repository_owner }}/x\n        BRANCH:",
      ),
  ],
  // 3 (security review: checks, statuses, id-token). deploy.yml jobs are also pinned by the A1 table, so these use
  // ci.yml and new workflows, where only writes() can fire.
  [
    3,
    "checks: write at the top of ci.yml",
    () => mutate(CI, "permissions:\n  contents: read\n", "permissions:\n  contents: read\n  checks: write\n"),
  ],
  [
    3,
    "statuses: write on a job of a new workflow",
    () =>
      withFile(
        ".github/workflows/lint.yml",
        "on: [pull_request]\npermissions:\n  contents: read\njobs:\n  lint:\n    runs-on: ubuntu-latest\n    permissions:\n      statuses: write\n    steps:\n      - run: echo hi\n",
      ),
  ],
  // N3 (security re-check): ci.yml permissions are allow-only, every value read or none.
  [
    3,
    "N3: issues: write at the top of ci.yml",
    () => mutate(CI, "permissions:\n  contents: read\n", "permissions:\n  contents: read\n  issues: write\n"),
  ],
  [
    3,
    "N3 near miss: pull-requests: write on the ci.yml check job",
    () =>
      mutate(
        CI,
        "  check:\n    runs-on: ubuntu-latest\n",
        "  check:\n    runs-on: ubuntu-latest\n    permissions:\n      pull-requests: write\n",
      ),
  ],
  [
    3,
    "N3 near miss: packages: writex (not read or none) at the top of ci.yml",
    () => mutate(CI, "permissions:\n  contents: read\n", "permissions:\n  contents: read\n  packages: writex\n"),
  ],
  [
    3,
    "id-token: write on the ci.yml check job",
    () =>
      mutate(
        CI,
        "  check:\n    runs-on: ubuntu-latest\n",
        "  check:\n    runs-on: ubuntu-latest\n    permissions:\n      contents: read\n      id-token: write\n",
      ),
  ],
  // 12 (B1: every wrangler line has exactly one --env-file /dev/null)
  [12, "--env-file dropped from versions upload", () => mutateLine(ACTION, UPLOAD_LINE, DROP_ENV_FILE)],
  [12, "--env-file dropped from secret list", () => mutateLine(ACTION, SECRET_LIST_LINE, DROP_ENV_FILE)],
  [
    12,
    "--env-file naming the staging dotenv file",
    () => mutateLine(ACTION, DEPLOY_LINE, (l) => l.replace("--env-file /dev/null", "--env-file .env.staging")),
  ],
  [
    12,
    "near miss: --env-file /dev/nullx",
    () => mutateLine(ACTION, UPLOAD_LINE, (l) => l.replace("--env-file /dev/null", "--env-file /dev/nullx")),
  ],
  [
    12,
    "near miss: --env-files /dev/null (not the option)",
    () => mutateLine(ACTION, UPLOAD_LINE, (l) => l.replace("--env-file /dev/null", "--env-files /dev/null")),
  ],
  [
    12,
    "a second --env-file after /dev/null (yargs array: both load)",
    () => mutateLine(ACTION, SECRET_LIST_LINE, (l) => l.replace("--env-file /dev/null", "--env-file /dev/null --env-file .env")),
  ],
  [
    12,
    "near miss: a second file through the camel-case alias --envFile",
    () => mutateLine(ACTION, DEPLOY_LINE, (l) => l.replace("--env-file /dev/null", "--env-file /dev/null --envFile .env.production")),
  ],
  // 12 tightening (security re-check): --env-file is a yargs array, so a positional right after /dev/null is a second
  // dotenv file. The next token must be a flag, a shell operator (redirect, pipe, ;) or the end of the command.
  [
    12,
    "a positional after --env-file /dev/null (yargs reads it as a second env file)",
    () =>
      mutateLine(ACTION, SECRET_LIST_LINE, (l) => l.replace("--env-file /dev/null --format", "--env-file /dev/null staging.vars --format")),
  ],
  [
    12,
    "near miss: a positional after --env-file=/dev/null (the = form)",
    () =>
      mutateLine(ACTION, UPLOAD_LINE, (l) => l.replace("--env-file /dev/null --message", "--env-file=/dev/null staging.vars --message")),
  ],
  // N1 (security re-check): every package.json script with --remote has exactly one --env-file /dev/null followed
  // by a flag, and exactly one --config wrangler.jsonc.
  [
    12,
    "N1: package.json db:migrate:staging without --env-file",
    () => mutate("package.json", "cimelia-studio-staging --env-file /dev/null --config", "cimelia-studio-staging --config"),
  ],
  [
    12,
    "N1: package.json db:migrate:remote with --env-file twice",
    () =>
      mutate(
        "package.json",
        "cimelia-inventory --env-file /dev/null --config",
        "cimelia-inventory --env-file /dev/null --env-file /dev/null --config",
      ),
  ],
  [
    12,
    "N1: package.json --env-file naming a dotenv file",
    () =>
      mutate(
        "package.json",
        "cimelia-studio-staging --env-file /dev/null --config",
        "cimelia-studio-staging --env-file .env.staging --config",
      ),
  ],
  [
    12,
    "N1 near miss: package.json --env-file /dev/null followed by the positional database name",
    () =>
      mutate(
        "package.json",
        "apply cimelia-studio-staging --env-file /dev/null --config",
        "apply --env-file /dev/null cimelia-studio-staging --config",
      ),
  ],
  [
    12,
    "N1: package.json db:migrate:remote without --config wrangler.jsonc",
    () =>
      mutate(
        "package.json",
        "--env-file /dev/null --config wrangler.jsonc --remote --env production",
        "--env-file /dev/null --remote --env production",
      ),
  ],
  [
    12,
    "N1 near miss: package.json --config wrangler.json (one letter short)",
    () => mutate("package.json", "--config wrangler.jsonc --remote --env staging", "--config wrangler.json --remote --env staging"),
  ],
  [
    12,
    "N1: package.json --config wrangler.jsonc twice",
    () =>
      mutate(
        "package.json",
        "--config wrangler.jsonc --remote --env staging",
        "--config wrangler.jsonc --config wrangler.jsonc --remote --env staging",
      ),
  ],
  [
    12,
    "N1: a new remote package.json script with neither flag",
    () =>
      mutate(
        "package.json",
        '"test": "vitest run",',
        '"test": "vitest run",\n\t\t"db:query:staging": "wrangler d1 execute cimelia-studio-staging --remote --env staging",',
      ),
  ],
  [
    8,
    "near miss: package.json --config naming another file",
    () => mutate("package.json", "--config wrangler.jsonc --remote --env production", "--config other.jsonc --remote --env production"),
  ],
  [
    8,
    "package.json -c wrangler.jsonc (the short alias)",
    () => mutate("package.json", "--config wrangler.jsonc --remote --env production", "-c wrangler.jsonc --remote --env production"),
  ],
  [
    12,
    "a new wrangler step in deploy.yml without --env-file",
    () =>
      mutate(
        DEPLOY,
        '        run: echo "staging deployed $GITHUB_SHA as version $VERSION_ID"\n',
        '        run: echo "staging deployed $GITHUB_SHA as version $VERSION_ID"\n\n      - name: whoami\n        run: env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler whoami --env staging\n',
      ),
  ],
  // 13 (B1: sparse checkout of pipeline paths only in the deploy jobs)
  [
    13,
    "deploy-staging without sparse-checkout (full checkout)",
    () => mutateInJob("deploy-staging", /\bsparse-checkout:/, "x-sparse-checkout:"),
  ],
  [
    13,
    "deploy-production with cone mode left at its default",
    () => mutateInJob("deploy-production", /\n\s+sparse-checkout-cone-mode: false/, ""),
  ],
  [
    13,
    "near miss: deploy-staging cone mode true",
    () => mutateInJob("deploy-staging", /sparse-checkout-cone-mode: false/, "sparse-checkout-cone-mode: true"),
  ],
  [
    13,
    "a dotenv file (/.env.production) added to deploy-production's sparse list",
    () => mutateInJob("deploy-production", /(\n\s+)\/wrangler\.jsonc\n/, "$1/wrangler.jsonc$1/.env.production\n"),
  ],
  [
    13,
    "wrangler.toml added to deploy-staging's sparse list (in list L, still refused)",
    () => mutateInJob("deploy-staging", /(\n\s+)\/wrangler\.jsonc\n/, "$1/wrangler.jsonc$1/wrangler.toml\n"),
  ],
  [
    13,
    "near miss: /wrangler.json (one letter short of /wrangler.jsonc)",
    () => mutateInJob("deploy-production", /(\n\s+)\/wrangler\.jsonc\n/, "$1/wrangler.json\n"),
  ],
  [13, "a wildcard pattern /*", () => mutateInJob("deploy-staging", /(\n\s+)\/\.npmrc\n/, "$1/.npmrc$1/*\n")],
  [
    13,
    "near miss: /wrangler.json* (a glob that also takes wrangler.json)",
    () => mutateInJob("deploy-staging", /(\n\s+)\/wrangler\.jsonc\n/, "$1/wrangler.json*\n"),
  ],
  [13, "a path outside list L (/app/)", () => mutateInJob("deploy-production", /(\n\s+)\/migrations\/\n/, "$1/migrations/$1/app/\n")],
  [13, "near miss: the root / (everything)", () => mutateInJob("deploy-staging", /(\n\s+)\/migrations\/\n/, "$1/migrations/$1/\n")],
  [13, "the action's /.github/ missing from deploy-staging", () => mutateInJob("deploy-staging", /\n\s+\/\.github\/(?=\n)/, "")],
  [
    13,
    "a step that disables the sparse checkout",
    () =>
      mutate(
        DEPLOY,
        "      - name: deploy-target\n        id: deploy\n        uses: ./.github/actions/deploy-target\n        with:\n          target: staging\n",
        "      - name: full tree\n        run: git sparse-checkout disable\n\n      - name: deploy-target\n        id: deploy\n        uses: ./.github/actions/deploy-target\n        with:\n          target: staging\n",
      ),
  ],
  // A22 (verifier gap, rev 7.1): each remote migration script names its own database and its own --env value.
  [
    8,
    "A22: db:migrate:remote and db:migrate:staging --env values swapped",
    () =>
      mutate(
        "package.json",
        "--remote --env @@",
        "--remote --env staging",
        mutate(
          "package.json",
          "--remote --env staging",
          "--remote --env production",
          mutate("package.json", "--remote --env production", "--remote --env @@"),
        ),
      ),
  ],
  [
    8,
    "A22: db:migrate:remote and db:migrate:staging database names swapped",
    () =>
      mutate(
        "package.json",
        "apply @@ ",
        "apply cimelia-studio-staging ",
        mutate(
          "package.json",
          "apply cimelia-studio-staging ",
          "apply cimelia-inventory ",
          mutate("package.json", "apply cimelia-inventory --env-file", "apply @@ --env-file"),
        ),
      ),
  ],
  [
    8,
    "A22 near miss: db:migrate:remote --env productionx",
    () => mutate("package.json", "--remote --env production", "--remote --env productionx"),
  ],
  [
    8,
    "A22 near miss: db:migrate:staging with a second --env production after --env staging",
    () => mutate("package.json", "--remote --env staging", "--remote --env staging --env production"),
  ],
  [
    8,
    "A22 near miss: db:migrate:staging applying cimelia-studio-stagingx",
    () => mutate("package.json", "apply cimelia-studio-staging ", "apply cimelia-studio-stagingx "),
  ],
  // Rule 8 / A22, env aliases: wrangler 4.170.0 declares `env: { alias: "e", type: "string" }` (wrangler-dist/cli.js
  // :215115), and its yargs-parser takes `-e x`, `-e=x`, `--env=x` and a short group such as `-ye x` (cli.js
  // :22664-22704). Every form counts toward "exactly one env flag" and the A22 value.
  [
    8,
    'env alias: --env "$TARGET" -e production on versions upload',
    () => mutateLine(ACTION, UPLOAD_LINE, (l) => l.replace('--env "$TARGET"', '--env "$TARGET" -e production')),
  ],
  [
    8,
    "env alias: -e=production after --env on versions deploy",
    () => mutateLine(ACTION, DEPLOY_LINE, (l) => l.replace('--env "$TARGET"', '--env "$TARGET" -e=production')),
  ],
  [
    8,
    "env alias: --env=production after --env on secret list",
    () => mutateLine(ACTION, SECRET_LIST_LINE, (l) => l.replace('--env "$TARGET"', '--env "$TARGET" --env=production')),
  ],
  [
    8,
    "env alias near miss: a short group -ye production (y, then e) after --env",
    () => mutateLine(ACTION, UPLOAD_LINE, (l) => l.replace('--env "$TARGET"', '--env "$TARGET" -ye production')),
  ],
  [
    8,
    "env alias: a new deploy.yml wrangler line with --env staging -e production",
    () =>
      mutate(
        DEPLOY,
        '        run: echo "staging deployed $GITHUB_SHA as version $VERSION_ID"\n',
        '        run: echo "staging deployed $GITHUB_SHA as version $VERSION_ID"\n\n      - name: whoami\n        run: env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler whoami --env staging -e production --env-file /dev/null\n',
      ),
  ],
  [
    8,
    "A22 env alias: db:migrate:staging --env staging -e production",
    () => mutate("package.json", "--remote --env staging", "--remote --env staging -e production"),
  ],
  [
    8,
    "A22 env alias: db:migrate:staging --env staging -e=production",
    () => mutate("package.json", "--remote --env staging", "--remote --env staging -e=production"),
  ],
  [
    8,
    "A22 env alias: db:migrate:remote --env production --env=staging",
    () => mutate("package.json", "--remote --env production", "--remote --env production --env=staging"),
  ],
  [
    8,
    "A22 env alias: db:migrate:remote -e staging (one flag, wrong value)",
    () => mutate("package.json", "--remote --env production", "--remote -e staging"),
  ],
  [
    8,
    "A22 env alias near miss: db:migrate:remote --env=productionx (one flag, = form)",
    () => mutate("package.json", "--remote --env production", "--remote --env=productionx"),
  ],
  [
    8,
    "env alias: a remote package.json script with -e twice",
    () =>
      mutate(
        "package.json",
        '"test": "vitest run",',
        '"test": "vitest run",\n\t\t"db:query:staging": "wrangler d1 execute cimelia-studio-staging --env-file /dev/null --config wrangler.jsonc --remote -e staging -e production",',
      ),
  ],
  // A22 / rule 8: --name in a package.json script (verifier gap).
  [
    8,
    "--name in a package.json script (db:migrate:staging)",
    () => mutate("package.json", "--remote --env staging", "--remote --env staging --name cimelia-inventory-staging"),
  ],
  // A19 (verifier gap): build/ and .wrangler/deploy/ are removed in the build job before the build steps.
  [10, "A19: the clean step removed from the build job", () => mutate(DEPLOY, CLEAN_STEP, "")],
  [
    10,
    "A19 near miss: the clean step removes build/ only",
    () => mutate(DEPLOY, CLEAN_STEP, CLEAN_STEP.replace("rm -rf build .wrangler/deploy", "rm -rf build")),
  ],
  [
    10,
    "A19 near miss: the clean step removes buildx and .wrangler/deploy",
    () => mutate(DEPLOY, CLEAN_STEP, CLEAN_STEP.replace("rm -rf build ", "rm -rf buildx ")),
  ],
  [
    10,
    "A19: the clean step moved after the build steps",
    () => mutate(DEPLOY, "      # The vite plugin writes", `${CLEAN_STEP}      # The vite plugin writes`, mutate(DEPLOY, CLEAN_STEP, "")),
  ],
];

describe("App. A2 rules fire on mutation fixtures", () => {
  it.each(MUTATIONS)("rule %i: %s", (rule, _name, make) => {
    const files = make();
    expect(files).not.toEqual(REAL);
    const problems = lintProblems(files);
    expect(problems, problems.join("\n")).toContainEqual(expect.stringMatching(new RegExp(`^rule ${rule}: `)));
  });

  it("every rule 1 to 13 has a mutation fixture (12, 13: security review B1)", () => {
    expect([...new Set(MUTATIONS.map(([r]) => r))].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
  });

  it.each([
    [
      "a new pull_request workflow",
      () => withFile(".github/workflows/lint.yml", "on: [pull_request]\npermissions:\n  contents: read\njobs: {}\n"),
    ],
    [
      "the Access login host in a comment (design4pro. is not design4pro/)",
      () => mutate(DEPLOY, "permissions: {}\n", "# Access: design4pro.cloudflareaccess.com\npermissions: {}\n"),
    ],
    [
      "a step name that says wrangler on a node step",
      () => mutate(ACTION, "    - name: required secrets check\n", "    - name: wrangler required secrets check --name x\n"),
    ],
    [
      "a comment line inside a run block that says pnpm exec wrangler",
      () =>
        mutate(
          ACTION,
          '        cat "$RUNNER_TEMP/migrations-list.txt"\n',
          '        # not pnpm exec wrangler --name x\n        cat "$RUNNER_TEMP/migrations-list.txt"\n',
        ),
    ],
    [
      "--env-file=/dev/null (the = form)",
      () => mutateLine(ACTION, UPLOAD_LINE, (l) => l.replace("--env-file /dev/null", "--env-file=/dev/null")),
    ],
    [
      '--env-file "/dev/null" (quoted)',
      () => mutateLine(ACTION, DEPLOY_LINE, (l) => l.replace("--env-file /dev/null", '--env-file "/dev/null"')),
    ],
    [
      "checks: read at the top of ci.yml (read is not write)",
      () => mutate(CI, "permissions:\n  contents: read\n", "permissions:\n  contents: read\n  checks: read\n"),
    ],
    ["release-pr keeps its full checkout (not a deploy job)", () => REAL],
    [
      "N3: contents: none and issues: read at the top of ci.yml (allow-only)",
      () => mutate(CI, "permissions:\n  contents: read\n", "permissions:\n  contents: none\n  issues: read\n"),
    ],
    [
      "12: --env-file /dev/null at the end of a wrangler line, then a redirect",
      () =>
        mutateLine(ACTION, SECRET_LIST_LINE, (l) =>
          l.replace("--env-file /dev/null --format json >", "--format json --env-file /dev/null >"),
        ),
    ],
    [
      "12: --env-file /dev/null last in a package.json script",
      () =>
        mutate(
          "package.json",
          "--env-file /dev/null --config wrangler.jsonc --remote --env staging",
          "--config wrangler.jsonc --remote --env staging --env-file /dev/null",
        ),
    ],
    ["N1: a local package.json script needs neither flag (db:migrate:local)", () => REAL],
    [
      '8: -e "$TARGET" as the only env flag on versions upload (the alias alone is one flag)',
      () => mutateLine(ACTION, UPLOAD_LINE, (l) => l.replace('--env "$TARGET"', '-e "$TARGET"')),
    ],
    [
      '8: --env="$TARGET" (the = form) as the only env flag on versions deploy',
      () => mutateLine(ACTION, DEPLOY_LINE, (l) => l.replace('--env "$TARGET"', '--env="$TARGET"')),
    ],
    [
      "8: --env-file /dev/null moved before --env (--env-file is not an env flag)",
      () =>
        mutateLine(ACTION, SECRET_LIST_LINE, (l) =>
          l.replace('--env "$TARGET" --env-file /dev/null', '--env-file /dev/null --env "$TARGET"'),
        ),
    ],
    [
      "8: a -e after a pipe belongs to grep, not wrangler",
      () =>
        mutateLine(ACTION, SECRET_LIST_LINE, (l) =>
          l.replace('--format json > "$RUNNER_TEMP/secret-list.json"', '--format json | grep -e name > "$RUNNER_TEMP/secret-list.json"'),
        ),
    ],
    [
      "A22: db:migrate:staging -e staging (the alias, right value)",
      () => mutate("package.json", "--remote --env staging", "--remote -e staging"),
    ],
    [
      "A22: db:migrate:remote --env=production (the = form, right value)",
      () => mutate("package.json", "--remote --env production", "--remote --env=production"),
    ],
    [
      "a git rev-list line in a deploy job (reads, does not change the tree)",
      () =>
        mutate(
          DEPLOY,
          '        run: echo "staging deployed $GITHUB_SHA as version $VERSION_ID"\n',
          '        run: git rev-list --count HEAD && echo "staging deployed $GITHUB_SHA as version $VERSION_ID"\n',
        ),
    ],
  ])("passes (near miss the other way): %s", (_name, make) => {
    expect(lintProblems(make())).toEqual([]);
  });
});

describe("envFlags (the test's own reader of wrangler's env flag)", () => {
  it.each<[string, string[]]>([
    ['env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler versions upload --env "$TARGET" --env-file /dev/null', ["$TARGET"]],
    ["wrangler d1 list --env-file /dev/null --env=staging", ["staging"]],
    ["wrangler d1 list -e staging", ["staging"]],
    ["wrangler d1 list -e=staging", ["staging"]],
    ["wrangler d1 list --e staging", ["staging"]],
    ["wrangler d1 list -ye staging", ["staging"]],
    ["wrangler d1 list --env staging -e production", ["staging", "production"]],
    ["wrangler d1 list --env-file /dev/null", []],
    ["wrangler d1 list --environment staging", []],
    ["wrangler d1 list --format json | grep -e staging", []],
    ["env -e x wrangler d1 list", []],
  ])("%s -> %j", (cmd, want) => {
    expect(envFlags(cmd)).toEqual(want);
  });
});

// ------------------------------------------------------------------ README: hand-run --remote wrangler lines

/**
 * README.md: every line inside a ``` fence that runs wrangler with --remote (a trailing shell comment dropped, comment
 * lines skipped) carries exactly one --env-file /dev/null (rule 12's envFileOk), exactly one --config wrangler.jsonc
 * and exactly one env flag (envFlags: --env, --env=, -e, -e=). Prose outside the fences is not read. Pure.
 */
export function readmeProblems(text: string): string[] {
  const p: string[] = [];
  let fenced = false;
  for (const raw of text.replace(/\r\n/g, "\n").split("\n")) {
    if (/^\s*```/.test(raw)) {
      fenced = !fenced;
      continue;
    }
    if (!fenced) continue;
    const l = raw.replace(/\s+#.*$/, "").trim();
    if (l === "" || l.startsWith("#") || !WRANGLER.test(l) || !/(^|\s)--remote(\s|$)/.test(l)) continue;
    if (!envFileOk(l)) p.push(`README --remote line must carry exactly one --env-file /dev/null, followed by a flag or the end: ${l}`);
    const configs = [...l.matchAll(/(?:^|\s)--config(?:=|\s+)(\S+)/g)].map((m) => m[1]);
    if (configs.length !== 1 || configs[0] !== "wrangler.jsonc")
      p.push(`README --remote line must carry exactly one --config wrangler.jsonc: ${l}`);
    const envs = envFlags(l);
    if (envs.length !== 1) p.push(`README --remote line must carry exactly one env flag (--env, -e), has ${JSON.stringify(envs)}: ${l}`);
  }
  return p;
}

describe("README: every --remote wrangler line reads no dotenv file and only wrangler.jsonc, with one env flag", () => {
  const README = "README.md";
  const R: Files = { [README]: readmeRaw };
  const REMOTE_LINE = /wrangler d1 migrations apply .*--remote/;

  it("passes the real README.md, which holds at least one --remote wrangler line in a code block", () => {
    expect(readmeRaw.split("\n").some((l) => REMOTE_LINE.test(l))).toBe(true);
    expect(readmeProblems(readmeRaw)).toEqual([]);
  });

  it.each([
    ["--env-file dropped", () => mutateLine(README, REMOTE_LINE, DROP_ENV_FILE, R)],
    [
      "--env-file naming a dotenv file",
      () => mutateLine(README, REMOTE_LINE, (l) => l.replace("--env-file /dev/null", "--env-file .env.production"), R),
    ],
    ["--config dropped", () => mutateLine(README, REMOTE_LINE, (l) => l.replace(" --config wrangler.jsonc", ""), R)],
    [
      "near miss: --config wrangler.json (one letter short)",
      () => mutateLine(README, REMOTE_LINE, (l) => l.replace("--config wrangler.jsonc", "--config wrangler.json"), R),
    ],
    [
      "near miss: -c wrangler.jsonc (the short alias is not counted as --config)",
      () => mutateLine(README, REMOTE_LINE, (l) => l.replace("--config wrangler.jsonc", "-c wrangler.jsonc"), R),
    ],
    [
      "--config wrangler.jsonc twice",
      () =>
        mutateLine(README, REMOTE_LINE, (l) => l.replace("--config wrangler.jsonc", "--config wrangler.jsonc --config wrangler.jsonc"), R),
    ],
    [
      "env alias: a second env flag -e staging",
      () => mutateLine(README, REMOTE_LINE, (l) => l.replace("--env production", "--env production -e staging"), R),
    ],
    [
      "env alias: a second env flag --env=staging",
      () => mutateLine(README, REMOTE_LINE, (l) => l.replace("--env production", "--env production --env=staging"), R),
    ],
    ["no env flag at all", () => mutateLine(README, REMOTE_LINE, (l) => l.replace(" --env production", ""), R)],
    [
      "a new --remote line in a code block with neither flag",
      () =>
        mutate(
          README,
          "./node_modules/.bin/wrangler d1 create ",
          "./node_modules/.bin/wrangler d1 execute cimelia-inventory --remote --env production --command 'select 1'\nenv -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler d1 create ",
          R,
        ),
    ],
  ])("fails: %s", (_name, make) => {
    const files = make();
    expect(files[README]).not.toBe(readmeRaw);
    expect(readmeProblems(files[README]).length).toBeGreaterThan(0);
  });

  it.each([
    ["a non-remote wrangler line needs no --config (d1 create)", () => R],
    [
      "a shell comment naming --remote inside the code block",
      () => mutate(README, "# From the app root.", "# --remote lines need --env-file /dev/null. From the app root.", R),
    ],
    [
      "prose (outside a code block) naming wrangler ... --remote",
      () => mutate(README, "For staging, use", "Run wrangler d1 migrations apply --remote only from the runbook. For staging, use", R),
    ],
    ["-e production as the only env flag", () => mutateLine(README, REMOTE_LINE, (l) => l.replace("--env production", "-e production"), R)],
    [
      "--env-file /dev/null last on the line (still not an env flag)",
      () =>
        mutateLine(
          README,
          REMOTE_LINE,
          (l) => l.replace(" --env-file /dev/null", "").replace("--env production", "--env production --env-file /dev/null"),
          R,
        ),
    ],
  ])("passes (near miss the other way): %s", (_name, make) => {
    expect(readmeProblems(make()[README])).toEqual([]);
  });
});

// ------------------------------------------------------------------ A10: the staged gate reads no deployment records

const GATE = ".github/scripts/staged-gate.mjs";
const RUNS_CALL = "const runs = await api(`/repos/${repo}/actions/workflows/deploy.yml/runs?${q}`);\n";

/** Static read of staged-gate.mjs (plan A10 "Deployment records are not read"; audit M3, P37). Pure. */
export function gateReadProblems(text: string): string[] {
  const p: string[] = [];
  // Comments are not code: drop block comments and whole-line // comments (a URL's // stays, it is not line-leading).
  const code = text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !l.trim().startsWith("//"))
    .join("\n");
  for (const m of code.matchAll(/(?:\b|_)deployments\b|\bstatuses\b|\/status\b/g))
    p.push(`names a deployment or status record in code: ${m[0]}`);
  const fetches = code.match(/\bfetch\(/g)?.length ?? 0;
  if (fetches !== 1) p.push(`expected exactly one fetch( (inside api), found ${fetches}`);
  // Every api( call (not its definition) takes a literal Actions runs or jobs path.
  const ALLOWED = /^api\(`\/repos\/\$\{repo\}\/actions\/(workflows\/deploy\.yml\/runs\?|runs\/\$\{[^`}]+\}\/jobs\?)[^`]*`\)/;
  for (const m of code.matchAll(/(?<!function\s)\bapi\(/g)) {
    const call = code.slice(m.index);
    if (!ALLOWED.test(call)) p.push(`an api( call that is not a literal Actions runs or jobs path: ${call.slice(0, 80)}`);
  }
  for (const m of code.matchAll(/\bexecFileSync\(/g)) {
    if (!code.slice(m.index).startsWith('execFileSync("git"'))
      p.push(`execFileSync runs something other than git: ${code.slice(m.index, m.index + 60)}`);
  }
  return p;
}

describe("A10: staged-gate.mjs reads Actions runs and jobs only, never deployment records", () => {
  it("passes the real staged-gate.mjs (its header comment names deployments; comments are not code)", () => {
    expect(REAL[GATE]).toContain("never deployments");
    expect(gateReadProblems(REAL[GATE])).toEqual([]);
  });

  it.each([
    [
      "an api call to the deployments endpoint",
      () => mutate(GATE, RUNS_CALL, `${RUNS_CALL}  await api(\`/repos/\${repo}/deployments?sha=\${second}\`);\n`),
    ],
    [
      "an api call to a commit's statuses",
      () => mutate(GATE, RUNS_CALL, `${RUNS_CALL}  await api(\`/repos/\${repo}/commits/\${second}/statuses\`);\n`),
    ],
    [
      "an api call to a commit's combined status",
      () => mutate(GATE, RUNS_CALL, `${RUNS_CALL}  await api(\`/repos/\${repo}/commits/\${second}/status\`);\n`),
    ],
    [
      "an api call with a computed path (cannot be checked)",
      () => mutate(GATE, RUNS_CALL, `${RUNS_CALL}  const p = "/repos/" + repo + "/deploy" + "ments";\n  await api(p);\n`),
    ],
    [
      "a second fetch outside api()",
      () => mutate(GATE, RUNS_CALL, `${RUNS_CALL}  await fetch(\`https://api.github.com/repos/\${repo}/environments\`);\n`),
    ],
    [
      "gh run through execFileSync",
      () => mutate(GATE, RUNS_CALL, `${RUNS_CALL}  execFileSync("gh", ["api", \`repos/\${repo}/deployments\`]);\n`),
    ],
    [
      "near miss: an Actions path outside runs and jobs (actions/…/deployments is still deployments)",
      () => mutate(GATE, RUNS_CALL, `${RUNS_CALL}  await api(\`/repos/\${repo}/actions/runs/\${Number(run?.id)}/pending_deployments\`);\n`),
    ],
  ])("fails: %s", (_name, make) => {
    const files = make();
    expect(files[GATE]).not.toBe(REAL[GATE]);
    expect(gateReadProblems(files[GATE]).length).toBeGreaterThan(0);
  });

  it.each([
    [
      "a second comment line naming deployments",
      () => mutate(GATE, RUNS_CALL, `${RUNS_CALL}  // not /repos/x/deployments: see audit M3\n`),
    ],
    [
      "a local name that only starts with deployments (deploymentsChecked)",
      () => mutate(GATE, RUNS_CALL, `${RUNS_CALL}  const deploymentsChecked = false;\n`),
    ],
  ])("passes (near miss the other way): %s", (_name, make) => {
    expect(gateReadProblems(make()[GATE])).toEqual([]);
  });
});

// ------------------------------------------------------------------ the verdict of ci.yml: the `check` job

/** The whole script of the `check` job. Pinned as text: the tests run in workerd, which has no shell to run it in. */
const VERDICT = [
  'if [ "$TEST_RESULT" != "success" ] || [ "$E2E_RESULT" != "success" ]; then',
  'echo "::error::CI failed: test=$TEST_RESULT, e2e=$E2E_RESULT"',
  "exit 1",
  "fi",
];

/**
 * The develop ruleset requires the check named `check`, and GitHub counts a skipped required check as passed. So
 * `check` always runs, waits for every other job of ci.yml (test and e2e, no more) and fails unless each result is
 * "success"; and no job or step of ci.yml may swallow a failure. Pure.
 */
function ciVerdictProblems(files: Files): string[] {
  const p: string[] = [];
  const ci = parseYaml(files[CI]) as Json;
  const jobs: Record<string, Json> = ci.jobs ?? {};
  const check = jobs.check;
  if (!isObj(check)) return ["ci.yml has no job `check`"];
  if (check.name !== "check") p.push("the job must be named `check`");
  if (check.if !== "always()") p.push("`check` must run with if: always()");
  const others = Object.keys(jobs).filter((id) => id !== "check");
  const needs = [check.needs ?? []].flat();
  if (JSON.stringify([...needs].sort()) !== JSON.stringify([...others].sort()))
    p.push(`\`check\` must need every other job (${others.join(", ")}), needs ${needs.join(", ")}`);
  // The verdict reads these two results only, so one more need would be waited for and then ignored.
  if (JSON.stringify([...needs].sort()) !== '["e2e","test"]') p.push(`\`check\` must need exactly test and e2e, needs ${needs.join(", ")}`);
  const steps: Json[] = check.steps ?? [];
  if (steps.length !== 1) p.push(`\`check\` must have one step, the verdict, has ${steps.length}`);
  const step = steps[0] ?? {};
  const wantEnv = { TEST_RESULT: "${{ needs.test.result }}", E2E_RESULT: "${{ needs.e2e.result }}" };
  if (norm(step.env) !== norm(wantEnv)) p.push(`the verdict must read both results: ${JSON.stringify(step.env)}`);
  if (JSON.stringify(runLines(step.run)) !== JSON.stringify(VERDICT)) p.push(`the verdict script differs: ${String(step.run)}`);
  if ("if" in step || "shell" in step) p.push("the verdict step takes no if and no shell");
  for (const [id, job] of Object.entries(jobs)) {
    if ("continue-on-error" in job) p.push(`ci.yml ${id}: continue-on-error turns a failure into success`);
    for (const s of job.steps ?? []) if ("continue-on-error" in s) p.push(`ci.yml ${id}: a step with continue-on-error hides its failure`);
  }
  return p;
}

/** deploy.yml deploys only after the whole of ci.yml succeeded: check calls it, build needs check, deploys need build. Pure. */
function deployGateProblems(files: Files): string[] {
  const p: string[] = [];
  const deploy = parseYaml(files[DEPLOY]) as Json;
  const d: Record<string, Json> = deploy.jobs ?? {};
  if (d.check?.uses !== "./.github/workflows/ci.yml" || "if" in (d.check ?? {}))
    p.push("deploy.yml `check` must call ci.yml, unconditionally");
  if (d.build?.needs !== "check" || "if" in (d.build ?? {})) p.push("deploy.yml build must need `check` and take no if");
  for (const id of ["deploy-staging", "deploy-production"]) {
    if (d[id]?.needs !== "build") p.push(`deploy.yml ${id} must need build`);
    if (/\b(always|failure|cancelled)\s*\(/.test(String(d[id]?.if ?? ""))) p.push(`deploy.yml ${id} runs after a failure`);
  }
  return p;
}

describe("ci.yml's `check` job is green only when every CI job succeeded", () => {
  it("passes the real ci.yml", () => {
    expect(ciVerdictProblems(REAL)).toEqual([]);
  });

  it("passes the verdict env written in the other order (a map has no order)", () => {
    const [t, e] = ["          TEST_RESULT: ${{ needs.test.result }}\n", "          E2E_RESULT: ${{ needs.e2e.result }}\n"];
    const files = mutate(CI, t + e, e + t);
    expect(files).not.toEqual(REAL);
    expect(ciVerdictProblems(files)).toEqual([]);
  });

  it.each([
    ["no if: always() (a failed need would skip `check`, which counts as passed)", () => mutate(CI, "    if: always()\n", "")],
    ["near miss: if: success()", () => mutate(CI, "    if: always()\n", "    if: success()\n")],
    ["near miss: if: ${{ !cancelled() }}", () => mutate(CI, "    if: always()\n", "    if: ${{ !cancelled() }}\n")],
    ["renamed: name: Check", () => mutate(CI, "    name: check\n", "    name: Check\n")],
    ["e2e left out of needs", () => mutate(CI, "    needs: [test, e2e]\n", "    needs: [test]\n")],
    ["a third job the verdict does not wait for", () => mutate(CI, "  check:\n", "  audit:\n    runs-on: ubuntu-latest\n\n  check:\n")],
    [
      "near miss: a third job that `check` waits for but the verdict does not read",
      () =>
        mutate(
          CI,
          "    needs: [test, e2e]\n",
          "    needs: [test, e2e, audit]\n",
          mutate(CI, "  check:\n", "  audit:\n    runs-on: ubuntu-latest\n\n  check:\n"),
        ),
    ],
    [
      "near miss: only a failure fails the verdict (skipped and cancelled pass)",
      () => mutate(CI, '[ "$TEST_RESULT" != "success" ]', '[ "$TEST_RESULT" = "failure" ]'),
    ],
    ["near miss: && (one failed job passes)", () => mutate(CI, '"success" ] || [', '"success" ] && [')],
    ["the verdict never fails (no exit 1)", () => mutate(CI, 'e2e=$E2E_RESULT"\n            exit 1\n', 'e2e=$E2E_RESULT"\n')],
    ["near miss: both variables read the test result", () => mutate(CI, "needs.e2e.result", "needs.test.result")],
    ["continue-on-error on the e2e job", () => mutate(CI, "  e2e:\n", "  e2e:\n    continue-on-error: true\n")],
    [
      "continue-on-error on the Test step",
      () => mutate(CI, "      - name: Test\n", "      - name: Test\n        continue-on-error: true\n"),
    ],
  ])("fails: %s", (_name, make) => {
    const files = make();
    expect(files).not.toEqual(REAL);
    expect(ciVerdictProblems(files).length).toBeGreaterThan(0);
  });
});

describe("deploy.yml deploys only after the whole of ci.yml succeeded", () => {
  it("passes the real deploy.yml", () => {
    expect(deployGateProblems(REAL)).toEqual([]);
  });

  it.each([
    ["deploy.yml build no longer needs check", () => mutate(DEPLOY, "    needs: check\n", "")],
    ["deploy.yml build runs even after a failed check", () => mutate(DEPLOY, "    needs: check\n", "    needs: check\n    if: always()\n")],
    ["deploy-production runs after a failed build", () => mutateInJob("deploy-production", /\n {4}if: /, "\n    if: always() && ")],
  ])("fails: %s", (_name, make) => {
    const files = make();
    expect(files).not.toEqual(REAL);
    expect(deployGateProblems(files).length).toBeGreaterThan(0);
  });
});

// ------------------------------------------------------------------ ci.yml's e2e shards

/** Both numbers come from the matrix, so a shard added or removed cannot leave a stale total behind. */
const SHARDED_E2E = "pnpm test:e2e --shard=${{ matrix.shard }}/${{ strategy.job-total }}";

/**
 * The e2e suite is split over a matrix, so a wrong split drops tests while every job stays green. `fail-fast: false`
 * lets each shard report; the shards are 1..N, N the size of a matrix with no other key (strategy.job-total counts
 * every matrix job: https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#strategy-context). Pure.
 */
function e2eShardProblems(files: Files): string[] {
  const p: string[] = [];
  const e2e: Json = (parseYaml(files[CI]) as Json).jobs?.e2e;
  if (e2e?.strategy?.["fail-fast"] !== false) p.push("e2e needs fail-fast: false");
  const matrix: Json = e2e?.strategy?.matrix ?? {};
  if (JSON.stringify(Object.keys(matrix)) !== '["shard"]') p.push(`the matrix must hold shard only, holds ${Object.keys(matrix)}`);
  const shards: Json[] = Array.isArray(matrix.shard) ? matrix.shard : [];
  const oneToN = shards.map((_, k) => k + 1);
  if (shards.length === 0 || JSON.stringify([...shards].sort((a, b) => a - b)) !== JSON.stringify(oneToN))
    p.push(`the shards must be 1..N, are ${JSON.stringify(matrix.shard)}`);
  const isRun = (l: string) => /\btest:e2e\b|\bplaywright test\b/.test(l);
  const runs: Json[] = (e2e?.steps ?? []).filter((s: Json) => runLines(s.run).some(isRun));
  const lines = runs.flatMap((s) => runLines(s.run).filter(isRun));
  if (JSON.stringify(lines) !== JSON.stringify([SHARDED_E2E]))
    p.push(`e2e must run \`${SHARDED_E2E}\` once, runs ${JSON.stringify(lines)}`);
  if (runs.some((s) => "if" in s)) p.push("the e2e step takes no if: a skipped step passes");
  // upload-artifact refuses a name that another job of the run has already used, so that shard's report is lost:
  // https://github.com/actions/upload-artifact/blob/ea165f8d65b6e75b540449e92b4886f43607fa02/README.md#not-uploading-to-the-same-artifact
  for (const s of (e2e?.steps ?? []).filter((x: Json) => String(x.uses).startsWith("actions/upload-artifact@")))
    if (!String(s.with?.name).includes("${{ matrix.shard }}")) p.push(`the artifact name is the same in every shard: ${s.with?.name}`);
  return p;
}

describe("ci.yml's e2e shards together run every test", () => {
  const SHARDS = "        shard: [1, 2, 3, 4]\n";
  const TOTAL = "${{ strategy.job-total }}";

  it("passes the real ci.yml", () => {
    expect(e2eShardProblems(REAL)).toEqual([]);
  });

  it.each([
    ["a gap in the shards", () => mutate(CI, SHARDS, "        shard: [1, 2, 4]\n")],
    ["a repeated shard", () => mutate(CI, SHARDS, "        shard: [1, 2, 3, 3]\n")],
    ["near miss: shards counted from 0", () => mutate(CI, SHARDS, "        shard: [0, 1, 2, 3]\n")],
    ["near miss: a second matrix key doubles job-total", () => mutate(CI, SHARDS, `${SHARDS}        node: [22, 24]\n`)],
    ["fail-fast: true", () => mutate(CI, "      fail-fast: false\n", "      fail-fast: true\n")],
    ["no fail-fast (GitHub's default is true)", () => mutate(CI, "      fail-fast: false\n", "")],
    ["no --shard (every job runs the whole suite)", () => mutate(CI, ` --shard=\${{ matrix.shard }}/${TOTAL}`, "")],
    ["near miss: the total written as a number", () => mutate(CI, TOTAL, "4")],
    ["near miss: job-index (counted from 0) as the shard", () => mutate(CI, "=${{ matrix.shard }}/", "=${{ strategy.job-index }}/")],
    [
      "a step if that runs the e2e in one shard only",
      () => mutate(CI, "      - name: E2E\n", "      - name: E2E\n        if: matrix.shard == 1\n"),
    ],
    ["one artifact name for all shards", () => mutate(CI, "playwright-report-${{ matrix.shard }}", "playwright-report")],
    [
      "near miss: the name holds the total, not the shard",
      () => mutate(CI, "playwright-report-${{ matrix.shard }}", `playwright-report-${TOTAL}`),
    ],
  ])("fails: %s", (_name, make) => {
    const files = make();
    expect(files).not.toEqual(REAL);
    expect(e2eShardProblems(files).length).toBeGreaterThan(0);
  });
});

// Fail-closed migration guard (plan docs/plans/studio-staging.md §3.6; text of docs/deploy/auto-deploy.md §2c,
// unchanged; P19). List L. Imports only node: built-ins (App. A2 rule 7).
// usage: node .github/scripts/migration-guard.mjs <migrationsDir> <pending file>...
// Exits 1 on any violation, a missing or misnamed file, or a parse problem. Runs for both targets.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, relative } from "node:path";

const [dir, ...pending] = process.argv.slice(2);
const NAME = /^\d{4}_[A-Za-z0-9_]+\.sql$/;
// Drizzle metadata is the only other content allowed under migrations/.
const META = /^meta\/(_journal\.json|\d{4}_snapshot\.json)$/;
const ACK_TEXT = "deploy-ack: destructive";

// Tokenise: drop string literals and comments, unquote identifiers, collapse whitespace.
// Returns the normalised SQL and whether a real line comment (at line start, outside any
// string) reads exactly "-- deploy-ack: destructive".
function scan(sql) {
  let out = "", i = 0, lineStart = true, ack = false;
  while (i < sql.length) {
    const c = sql[i], n = sql[i + 1];
    if (c === "-" && n === "-") {
      let e = sql.indexOf("\n", i); if (e < 0) e = sql.length;
      if (lineStart && sql.slice(i + 2, e).trim() === ACK_TEXT) ack = true;
      i = e; out += " "; continue;
    }
    if (c === "/" && n === "*") { const e = sql.indexOf("*/", i + 2); if (e < 0) throw new Error("unterminated /* comment"); i = e + 2; out += " "; lineStart = false; continue; }
    if (c === "'") { i++; for (;;) { if (i >= sql.length) throw new Error("unterminated string"); if (sql[i] === "'" && sql[i + 1] === "'") { i += 2; continue; } if (sql[i] === "'") { i++; break; } i++; } out += "''"; lineStart = false; continue; }
    const close = { '"': '"', "`": "`", "[": "]" }[c];
    if (close) { const e = sql.indexOf(close, i + 1); if (e < 0) throw new Error("unterminated identifier"); out += sql.slice(i + 1, e); i = e + 1; lineStart = false; continue; }
    if (c === "\n") lineStart = true; else if (!/\s/.test(c)) lineStart = false;
    out += c; i++;
  }
  return { sql: out.replace(/\s+/g, " ").trim(), ack };
}
const ident = (s) => s.replace(/^main\./i, "").toLowerCase();

let failed = false;
const fail = (msg) => { console.error("::error::" + msg); failed = true; };

if (!dir || !existsSync(dir)) { console.error("::error::usage: migration-guard.mjs <migrationsDir> <pending file>..."); process.exit(2); }

// 1. Layout: every file under migrations/ (recursively) is a well-named .sql file at the top level,
//    or Drizzle metadata in meta/.
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
const files = walk(dir).map((f) => relative(dir, f).split("\\").join("/"));
for (const f of files) if (!NAME.test(f) && !META.test(f)) fail(`${dir}/${f}: not NNNN_name.sql at the top level and not Drizzle metadata`);
const sqlFiles = files.filter((f) => NAME.test(f)).sort();

// 2. Parents of every key with a referential action (CASCADE, SET NULL, SET DEFAULT).
//    Union of (a) a scan of all SQL migrations and (b) the latest Drizzle snapshot's foreign keys.
const parents = new Set();
const ACTION = /^(cascade|set null|set default)$/i;
for (const f of sqlFiles) {
  const { sql } = scan(readFileSync(join(dir, f), "utf8"));
  for (const m of sql.matchAll(/REFERENCES ([\w.]+) ?\([^)]*\)([^,;]*)/gi)) {
    if (/ON (DELETE|UPDATE) (CASCADE|SET NULL|SET DEFAULT)/i.test(m[2])) parents.add(ident(m[1]));
  }
}
const snaps = files.filter((f) => /^meta\/\d{4}_snapshot\.json$/.test(f)).sort();
if (sqlFiles.length && !snaps.length) fail(`${dir}/meta: no Drizzle snapshot found`);
if (snaps.length) {
  let snap;
  try { snap = JSON.parse(readFileSync(join(dir, snaps.at(-1)), "utf8")); } catch (e) { fail(`${snaps.at(-1)}: ${e.message}`); }
  const tables = snap?.tables;
  if (!tables || typeof tables !== "object") fail(`${snaps.at(-1)}: no tables`);
  else for (const t of Object.values(tables)) for (const fk of Object.values(t.foreignKeys ?? {})) {
    if (typeof fk?.tableTo !== "string") { fail(`${snaps.at(-1)}: foreign key without tableTo`); continue; }
    if (ACTION.test(fk.onDelete ?? "") || ACTION.test(fk.onUpdate ?? "")) parents.add(ident(fk.tableTo));
  }
}

const ALLOWED = [
  /^SELECT 1$/i,                  // the no-op used for hand-run migrations (auto-deploy.md section 3, rule 3)
  /^CREATE TABLE /i,
  /^CREATE (UNIQUE )?INDEX /i,
  /^ALTER TABLE [\w.]+ ADD (COLUMN )?(?!CONSTRAINT )/i,
  /^INSERT INTO (?!.*\bON CONFLICT\b)(?!.*\bDO UPDATE\b)/i, // plain INSERT only: no upsert, no OR REPLACE
];

for (const f of pending) {
  const p = join(dir, f);
  if (!NAME.test(f) || !existsSync(p)) { fail(`${f}: listed as pending but missing or misnamed in ${dir}/`); continue; }
  let res;
  try { res = scan(readFileSync(p, "utf8")); } catch (e) { fail(`${f}: ${e.message}`); continue; }
  const stmts = res.sql.split(";").map((s) => s.trim()).filter(Boolean);
  if (!stmts.length) { fail(`${f}: empty or comment-only; a hand-run no-op must contain 'SELECT 1;'`); continue; }
  for (const st of stmts) {
    // Hard blocks: no ack can override these.
    if (/\bd1_migrations\b/i.test(st)) { fail(`${f}: touches d1_migrations. Hard block.`); continue; }
    const drop = st.match(/^DROP TABLE (IF EXISTS )?([\w.]+)/i);
    if (drop && parents.has(ident(drop[2]))) {
      fail(`${f}: DROP TABLE ${drop[2]}: parent of a CASCADE/SET NULL/SET DEFAULT key; child rows would be deleted or nulled. Hard block; run by hand with the user's yes.`);
      continue;
    }
    // REPLACE deletes the conflicting row first, which fires the parent's ON DELETE actions.
    // Anywhere in the statement: INSERT OR REPLACE INTO, REPLACE INTO, WITH ... INSERT OR REPLACE INTO, UPDATE OR REPLACE.
    const replTargets = [...st.matchAll(/\b(?:OR REPLACE|REPLACE) INTO ([\w.]+)/gi), ...st.matchAll(/\bUPDATE OR REPLACE ([\w.]+)/gi)].map((m) => m[1]);
    const replParent = replTargets.find((t) => parents.has(ident(t)));
    if (replParent) { fail(`${f}: REPLACE into ${replParent}: parent of a referential-action key; replaced rows delete or null their children. Hard block.`); continue; }
    const ren = st.match(/^ALTER TABLE ([\w.]+) RENAME TO /i);
    if (ren && parents.has(ident(ren[1]))) { fail(`${f}: ALTER TABLE ${ren[1]} RENAME TO: parent of a referential-action key. Hard block.`); continue; }
    if (ALLOWED.some((re) => re.test(st))) continue;
    if (!res.ack) fail(`${f}: not on the allowlist and no '-- ${ACK_TEXT}' comment line: ${st.slice(0, 120)}`);
  }
}
if (failed) process.exit(1);
console.log(`migration guard ok: ${pending.length} pending; protected parents: ${[...parents].sort().join(", ")}`);

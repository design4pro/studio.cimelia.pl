// Reads the output of `wrangler d1 migrations list <db> --remote --env <target>` and prints the pending file
// names, one per line (nothing when none). Fails closed on any output it does not recognise.
// The two recognised forms are the only ones wrangler 4.170.0 prints (docs/deploy/auto-deploy.md §2a notes,
// read in wrangler-dist/cli.js). List L. Imports only node: built-ins (App. A2 rule 7).
// usage: node .github/scripts/pending-migrations.mjs <list output file>
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const NAME = /[0-9]{4}_[A-Za-z0-9_]+\.sql/g;

/** Pending migration names from the list output. Throws on unrecognised output. */
export function pendingMigrations(text) {
  const plain = text.replace(/\x1b\[[0-9;]*m/g, "");
  if (plain.includes("No migrations to apply!")) {
    if (plain.includes("Migrations to be applied:")) throw new Error("list output says both none and some");
    return [];
  }
  const at = plain.indexOf("Migrations to be applied:");
  if (at < 0) throw new Error("unrecognised 'd1 migrations list' output");
  const table = plain.slice(at);
  const names = [...new Set(table.match(NAME) ?? [])].sort();
  if (names.length === 0) throw new Error("the pending table has no file names");
  // Every data row of the table must hold a well-formed name (cli-table3: rows start with a border character).
  const rows = table.split("\n")
    .filter((l) => /^[│|]/.test(l))
    .filter((l) => !/^[│|]\s*Name\s*[│|]/.test(l));
  if (rows.length !== names.length) throw new Error(`the pending table has ${rows.length} rows but ${names.length} well-formed names`);
  return names;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const names = pendingMigrations(readFileSync(process.argv[2], "utf8"));
    if (names.length) process.stdout.write(names.join("\n") + "\n");
  } catch (e) {
    console.error(`::error::${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
}

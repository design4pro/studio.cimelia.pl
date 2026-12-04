// Body of the develop -> main release PR (plan docs/plans/studio-staging.md §3.6, App. A1.5, D3, M4). List L.
// Imports only node: built-ins (A2 rule 7).
// usage: node .github/scripts/release-pr-body.mjs <changed-paths file> <subjects file> <version id> <url>
//   changed paths: `git diff --name-only origin/main <develop sha>`; subjects: `git log --format=%s origin/main..<sha>`.
// Reads .github/list-l.txt from the checkout root. Prints the body to stdout.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const MAX_SUBJECTS = 200;

/** Patterns of list-l.txt: one per line, `#` starts a comment, blank lines ignored. */
export function parseListL(text) {
  return text.split("\n").map((l) => l.replace(/#.*/, "").trim()).filter(Boolean);
}

/** Glob to RegExp: `**` any number of path segments, `*` within one segment, everything else literal. */
export function globToRegExp(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*" && glob[i + 1] === "*") {
      i++;
      if (glob[i + 1] === "/") { i++; re += "(?:.*/)?"; } else re += ".*";
    } else if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

/** Changed paths that match any list-L pattern, sorted. */
export function listLMatches(changedPaths, listL) {
  const res = listL.map(globToRegExp);
  return [...new Set(changedPaths.filter((p) => res.some((r) => r.test(p))))].sort();
}

const fence = (s) => s.replace(/`/g, "'");

/**
 * Pure. changedPaths: string[]; listL: string[] (patterns); subjects: string[]; version: { id, url }.
 * The list-L section comes first (M4), then the commits, then the staging version.
 */
export function releasePrBody(changedPaths, listL, subjects, version) {
  const hits = listLMatches(changedPaths, listL);
  const lines = ["## Pipeline paths changed (list L)", ""];
  if (hits.length === 0) lines.push("none");
  else {
    lines.push("These paths run in the deploy jobs with a Cloudflare token, or guard them. Review them before you merge.", "");
    for (const h of hits) lines.push(`- \`${fence(h)}\``);
  }
  lines.push("", "## Commits in main..develop", "");
  const shown = subjects.slice(0, MAX_SUBJECTS);
  if (shown.length === 0) lines.push("none");
  for (const s of shown) lines.push(`- ${s.replace(/\r?\n/g, " ")}`);
  if (subjects.length > shown.length) lines.push(`- … and ${subjects.length - shown.length} more`);
  lines.push("", "## Staging", "");
  lines.push(`- Version: \`${fence(String(version?.id ?? "unknown"))}\``);
  lines.push(`- URL: ${version?.url ?? "unknown"}`);
  lines.push("", "Merging this PR deploys production at once (D1). Only the user merges it (D7).");
  return lines.join("\n") + "\n";
}

const readLines = (f) => readFileSync(f, "utf8").split("\n").map((l) => l.trim()).filter(Boolean);

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [changedFile, subjectsFile, id, url] = process.argv.slice(2);
  try {
    const listL = parseListL(readFileSync(".github/list-l.txt", "utf8"));
    if (listL.length === 0) throw new Error(".github/list-l.txt is empty");
    process.stdout.write(releasePrBody(readLines(changedFile), listL, readLines(subjectsFile), { id, url }));
  } catch (e) {
    console.error(`::error::${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
}

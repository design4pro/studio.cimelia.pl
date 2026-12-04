# Shared helpers for the T6 staging probes (plan docs/plans/studio-staging.md §6.2, §7.1).
# Sourced by p3-vitest-env.sh, p46-headers.sh and p47-place.sh. LOCAL ONLY:
# - every wrangler call is --dry-run or a local `wrangler dev`;
# - CLOUDFLARE_API_BASE_URL points at a 127.0.0.1 stub that records method + path only;
# - the token and account id are fake literals.
# Scratch rule (§6.2): all installs and builds happen under PROBE_ROOT, outside studio/ and never a parent of it.
# Evidence (logs, trees) goes to studio/e2e/.tmp/probes/<probe>/ and nothing else is written inside studio/.
# (Runs before step 5 wrote to e2e/.tmp/probes-0h/; see RESULTS-0h.md.)

# ---------------------------------------------------------------- SET ME
# PROBE_ROOT: absolute scratch dir outside studio/ (for example "$TMPDIR/cimelia-staging-probes").
# STORE_DIR (optional): pnpm store to reuse; defaults to "$PROBE_ROOT/.pnpm-store". Must also be outside studio/.
# PROBE_SOURCE (optional): "head" (default: the committed tree, `git archive HEAD`) or "worktree" (the working
#   tree with uncommitted edits, by rsync with the secrets-file excludes). Use "worktree" only to probe a change
#   that is not committed yet, and say so in the results.
: "${PROBE_ROOT:?SET ME: export PROBE_ROOT=<absolute dir outside studio/>}"
PROBE_SOURCE="${PROBE_SOURCE:-head}"
case "$PROBE_SOURCE" in head|worktree) ;; *) echo "REFUSED: PROBE_SOURCE must be head or worktree" >&2; exit 2;; esac
# ----------------------------------------------------------------------

set -u
set -o pipefail
PROBES_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
STUDIO="$(cd "$PROBES_DIR/../../.." && pwd -P)"
[ -f "$STUDIO/wrangler.jsonc" ] && [ -f "$STUDIO/package.json" ] || { echo "REFUSED: cannot find studio/ from $PROBES_DIR" >&2; exit 2; }

case "$PROBE_ROOT" in /*) ;; *) echo "REFUSED: PROBE_ROOT must be absolute" >&2; exit 2;; esac
mkdir -p "$PROBE_ROOT"
PROBE_ROOT="$(cd "$PROBE_ROOT" && pwd -P)"
STORE_DIR="${STORE_DIR:-$PROBE_ROOT/.pnpm-store}"
inside(){ case "$1/" in "$2"/*) return 0;; *) return 1;; esac; }   # $1 is $2 or below it
for d in "$PROBE_ROOT" "$STORE_DIR"; do
  inside "$d" "$STUDIO" && { echo "REFUSED: $d is inside studio/ ($STUDIO)" >&2; exit 2; }
  inside "$STUDIO" "$d" && { echo "REFUSED: $d is a parent of studio/ ($STUDIO)" >&2; exit 2; }
done
inside "$(pwd -P)" "$STUDIO" && cd "$PROBE_ROOT"   # never run from inside studio/

export CI=1 WRANGLER_SEND_METRICS=false
unset CLOUDFLARE_ENV CLOUDFLARE_API_BASE_URL CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID
strip(){ sed -E 's/\x1b\[[0-9;]*m//g'; }
log(){ printf '%s\n' "$*" | tee -a "$OUT"; }
evid_init(){ EVID="$STUDIO/e2e/.tmp/probes/$1"; rm -rf "$EVID"; mkdir -p "$EVID"; OUT="$EVID/$1.out"; : > "$OUT"; }

# Fake Cloudflare API on 127.0.0.1: records METHOD + path only, answers 400 (token verify 200).
start_stub(){
  STUB_LOG="$EVID/stub.log"; rm -f "$STUB_LOG" "$STUB_LOG.port"
  cat > "$PROBE_ROOT/stub-api.mjs" <<'JS'
import http from "node:http"; import fs from "node:fs";
const log = process.argv[2];
const s = http.createServer((req, res) => {
  fs.appendFileSync(log, `${req.method} ${req.url.split("?")[0]}\n`); req.resume();
  const ok = req.url.split("?")[0].endsWith("/user/tokens/verify");
  res.writeHead(ok ? 200 : 400, { "content-type": "application/json" });
  res.end(JSON.stringify(ok ? { success: true, errors: [], messages: [], result: { id: "x", status: "active" } }
    : { success: false, errors: [{ code: 10000, message: "probe stub: refused" }], messages: [], result: null }));
});
s.listen(0, "127.0.0.1", () => fs.writeFileSync(log + ".port", String(s.address().port)));
JS
  node "$PROBE_ROOT/stub-api.mjs" "$STUB_LOG" & STUB_PID=$!
  for _ in $(seq 50); do [ -s "$STUB_LOG.port" ] && break; sleep 0.1; done
  export CLOUDFLARE_API_BASE_URL="http://127.0.0.1:$(cat "$STUB_LOG.port")/client/v4"
  export CLOUDFLARE_API_TOKEN=fake-probe-token CLOUDFLARE_ACCOUNT_ID=00000000000000000000000000000000
  touch "$STUB_LOG"
}
stop_stub(){ [ -n "${STUB_PID:-}" ] && kill "$STUB_PID" 2>/dev/null; STUB_PID=; }

# Every wrangler call goes through w(): refuses unless the API base is the local stub; CLOUDFLARE_ENV unset.
# Run it from the directory that should be wrangler's working directory.
w(){
  case "${CLOUDFLARE_API_BASE_URL:-}" in http://127.0.0.1:*) ;; *) echo "REFUSED: CLOUDFLARE_API_BASE_URL is not a 127.0.0.1 stub" >&2; return 2;; esac
  inside "$(pwd -P)" "$STUDIO" && { echo "REFUSED: wrangler cwd is inside studio/" >&2; return 2; }
  env -u CLOUDFLARE_ENV "$WR" "$@"
}

# fs read tracer: NODE_OPTIONS=--require <it>; logs every fs path matching TRACE_MATCH (a regex) to TRACE_LOG.
write_tracer(){
  TRACER="$PROBE_ROOT/fs-trace.cjs"
  cat > "$TRACER" <<'JS'
const fs = require("node:fs"); const re = new RegExp(process.env.TRACE_MATCH); const out = process.env.TRACE_LOG;
const note = (m, p) => { try { const s = typeof p === "string" ? p : p instanceof URL ? p.pathname : Buffer.isBuffer(p) ? p.toString() : null;
  if (s && re.test(s)) fs.appendFileSync(out, `${process.pid} ${m} ${s}\n`); } catch {} };
for (const m of ["readFileSync","existsSync","statSync","lstatSync","openSync","accessSync","readdirSync","realpathSync","readFile","stat","lstat","access","open","readdir","createReadStream"]) {
  const orig = fs[m]; if (typeof orig !== "function") continue;
  fs[m] = function (p, ...a) { note(m, p); return orig.call(this, p, ...a); };
  if (m === "realpathSync" && orig.native) fs[m].native = orig.native;
}
for (const m of ["readFile","stat","lstat","access","open","readdir"]) { const o = fs.promises[m]; fs.promises[m] = function (p, ...a) { note("promises."+m, p); return o.call(this, p, ...a); }; }
JS
}

# Copy the studio tree to $1.
# - head (default): `git archive HEAD` carries tracked files only, so no .dev.vars*, .env*, node_modules, build/ or
#   .wrangler/ can come along, and someone else's uncommitted edits stay out.
# - worktree: rsync of the working tree with the secrets-file excludes (CLAUDE.md), and without node_modules,
#   build/, .wrangler/, .react-router/ and e2e/.tmp/.
# Then add the probe env blocks if studio's wrangler.jsonc has none yet (fake ids, as in 0d; never deployed).
copy_source(){
  local dst="$1"; rm -rf "$dst"; mkdir -p "$dst"
  if [ "$PROBE_SOURCE" = worktree ]; then
    rsync -a --exclude '.dev.vars*' --exclude '.env*' --exclude node_modules --exclude /build --exclude .wrangler \
      --exclude /.react-router --exclude /e2e/.tmp --exclude /e2e/evidence --exclude .git "$STUDIO/" "$dst/"
  else
    git -C "$STUDIO" archive --format=tar HEAD | tar -x -C "$dst"
  fi
  node - "$dst/wrangler.jsonc" <<'JS'
const fs = require("node:fs"); const f = process.argv[2]; const src = fs.readFileSync(f, "utf8");
let o = "", i = 0, str = false;            // strip // and /* */ comments outside strings, then trailing commas
while (i < src.length) { const c = src[i], n = src[i + 1];
  if (str) { o += c; if (c === "\\") { o += n; i += 2; continue; } if (c === '"') str = false; i++; continue; }
  if (c === '"') { str = true; o += c; i++; continue; }
  if (c === "/" && n === "/") { while (i < src.length && src[i] !== "\n") i++; continue; }
  if (c === "/" && n === "*") { i = src.indexOf("*/", i + 2) + 2; continue; }
  o += c; i++; }
const cfg = JSON.parse(o.replace(/,(\s*[}\]])/g, "$1"));
if (!cfg.env) {
  const top = { vars: cfg.vars, secrets: cfg.secrets, d1_databases: cfg.d1_databases, r2_buckets: cfg.r2_buckets, routes: cfg.routes, workers_dev: cfg.workers_dev, preview_urls: cfg.preview_urls };
  cfg.env = {
    production: { name: cfg.name, ...structuredClone(top), vars: { APP_ENV: "production", ...cfg.vars } },
    staging: { vars: { APP_ENV: "staging", BETTER_AUTH_URL: "https://preview-studio.cimelia.pl", AUTH_EXTRA_ORIGINS: "", REDIRECT_HOSTS: "",
        ACCESS_TEAM_DOMAIN: "probe-team.cloudflareaccess.com", ACCESS_AUD: "probe-aud-0000" },
      secrets: cfg.secrets,
      d1_databases: [{ binding: "DB", database_name: "cimelia-studio-staging", database_id: "00000000-0000-4000-8000-0000000000aa", migrations_dir: "migrations" }],
      r2_buckets: [{ binding: "IMAGES", bucket_name: "cimelia-studio-staging-images-fake" }],
      routes: [{ pattern: "preview-studio.cimelia.pl", custom_domain: true }], workers_dev: false, preview_urls: false } };
  fs.writeFileSync(f, "// PROBE COPY (T6). env blocks added by e2e/staging/probes/lib.sh with fake ids; never deployed.\n" + JSON.stringify(cfg, null, "\t") + "\n");
  console.log("env blocks added (studio wrangler.jsonc has no env yet)");
} else console.log("studio wrangler.jsonc already has env: " + Object.keys(cfg.env).join(","));
JS
}

# Install in $1 with no scripts and no pnpmfile, own store and cache (P34). pnpm is never run inside studio/.
install_deps(){
  ( cd "$1" && pnpm install --frozen-lockfile --ignore-scripts --ignore-pnpmfile \
      --store-dir "$STORE_DIR" --cache-dir "$PROBE_ROOT/.pnpm-cache" ) > "$EVID/install-$(basename "$(dirname "$1")")-$(basename "$1").log" 2>&1
}

# Clean build of env $2 (staging|production) in app dir $1, by the local binary (no pnpm exec: P34).
build_env(){
  ( cd "$1" && rm -rf build .wrangler/deploy && CLOUDFLARE_ENV="$2" ./node_modules/.bin/react-router build ) \
    > "$EVID/build-$2-$3.log" 2>&1
}
built_summary(){ node -e 'const c=require(process.argv[1]+"/build/server/wrangler.json");console.log(`name=${c.name} target=${c.targetEnvironment} configPath=${c.configPath} userConfigPath=${c.userConfigPath} assets.directory=${c.assets&&c.assets.directory}`)' "$1"; }

D18_HEADERS=$'/*\n  X-Robots-Tag: noindex, nofollow\n'

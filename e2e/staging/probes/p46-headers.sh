#!/usr/bin/env bash
# P46 (plan docs/plans/studio-staging.md §7.1, step 0h; T6; L10 reuses the serve part).
# Claim: Workers Static Assets apply a build/client/_headers rule `/*` to asset responses, never serve /_headers
# itself, and leave Worker responses alone; the vite plugin build and `versions upload` carry the file.
# LOCAL ONLY: builds under PROBE_ROOT, `versions upload --dry-run`, `wrangler dev` on 127.0.0.1. No upload, no login.
# Results of the first run (wrangler 4.170.0): e2e/staging/probes/RESULTS-0h.md. Re-run after any wrangler bump (§6.2).
#
# Usage: PROBE_ROOT=<abs dir outside studio/> [STORE_DIR=<pnpm store>] [PROBE_SOURCE=head|worktree] [P46_PORT=8946] \
#          bash e2e/staging/probes/p46-headers.sh        (from the studio root)
# Evidence: e2e/.tmp/probes/p46/
source "$(dirname "$0")/lib.sh"
PORT="${P46_PORT:-8946}"
evid_init p46
ROOT="$PROBE_ROOT/p46"; APP="$ROOT/app"
write_tracer; start_stub; trap 'stop_stub; [ -n "${DEV_PID:-}" ] && kill $DEV_PID 2>/dev/null' EXIT

log "# P46 run $(date -u +%FT%TZ) | studio HEAD $(git -C "$STUDIO" rev-parse --short HEAD) | source $PROBE_SOURCE | app copy $APP"
log "copy: $(copy_source "$APP")"
install_deps "$APP" || { log "FAIL install (see install log)"; exit 1; }
WR="$APP/node_modules/.bin/wrangler"; log "wrangler $(cd "$APP" && "$WR" --version 2>/dev/null | tail -1)"
mkdir -p "$APP/public"

# ---------- (a) the vite plugin build carries _headers into build/client
log ""; log "## (a) build carries the file"
printf '%s' "$D18_HEADERS" > "$APP/public/_headers"
build_env "$APP" staging public-headers || { log "FAIL staging build (public/_headers)"; exit 1; }
if cmp -s "$APP/public/_headers" "$APP/build/client/_headers"; then log "a1 PASS public/_headers -> build/client/_headers, byte-equal"; else log "a1 FAIL build/client/_headers missing or different"; fi
log "a1 built: $(built_summary "$APP")"
log "a1 build/client/.assetsignore: $(tr '\n' ' ' < "$APP/build/client/.assetsignore" 2>/dev/null || echo none)"
(cd "$APP/build" && find . -type f | sort) > "$EVID/tree-staging-public-headers.txt"

rm "$APP/public/_headers"
build_env "$APP" staging place || { log "FAIL staging build"; exit 1; }
[ -e "$APP/build/client/_headers" ] && log "a2 FAIL a build without public/_headers still has build/client/_headers" || log "a2 PASS a build without public/_headers has no build/client/_headers (control)"
# What A1.2 step 7 (place) writes for staging, plus one probe-only header in the same rule. Once the app sets
# X-Robots-Tag itself (step 2), only X-P46-Probe can show whether a Worker response was touched by _headers.
printf '%s  X-P46-Probe: from-_headers\n' "$D18_HEADERS" > "$APP/build/client/_headers"
log "a2 wrote the D18 literal (+ X-P46-Probe line) to build/client/_headers after the build (place emulation); assets.directory in built config: $(node -p 'require(process.argv[1]).assets.directory' "$APP/build/server/wrangler.json")"

# ---------- (b) versions upload --dry-run reads it
log ""; log "## (b) versions upload --dry-run"
export TRACE_MATCH='_headers$' TRACE_LOG="$EVID/b-trace-headers.log"; : > "$TRACE_LOG"
OUTD="$EVID/b-outdir"; mkdir -p "$OUTD"
( cd "$APP" && NODE_OPTIONS="--require $TRACER" w versions upload --env staging --message p46 --dry-run --outdir "$OUTD" ) > "$EVID/b-upload-dry.log" 2>&1; code=$?
unset TRACE_MATCH TRACE_LOG
log "b exit=$code redirect=$(strip < "$EVID/b-upload-dry.log" | grep -c 'Using redirected') | _headers reads: $(awk '{print $2" "$3}' "$EVID/b-trace-headers.log" | sort -u | tr '\n' ';')"
log "b output mentions _headers: $(strip < "$EVID/b-upload-dry.log" | grep -c '_headers') line(s); outdir holds _headers: $(find "$OUTD" -name '_headers' | wc -l | tr -d ' ')"
log "b stub saw: $(sort -u "$STUB_LOG" | tr '\n' ' ')"

# ---------- (c) serve: wrangler dev on the built output
probe_get(){ # $1 label, $2 path; prints status, X-Robots-Tag, content-type, served-the-literal?
  local h="$EVID/c-$1-$(echo "$2" | tr '/?%.' '____').hdr" b; b="${h%.hdr}.body"
  curl -s --path-as-is -o "$b" -D "$h" --max-time 20 "http://127.0.0.1:$PORT$2"
  local st xr pr ct lit; pr=$(grep -i '^x-p46-probe:' "$h" | tr -d '\r' | cut -d' ' -f2-); st=$(head -1 "$h" | tr -d '\r' | cut -d' ' -f2); xr=$(grep -i '^x-robots-tag:' "$h" | tr -d '\r' | cut -d' ' -f2- ); ct=$(grep -i '^content-type:' "$h" | tr -d '\r' | cut -d' ' -f2-)
  lit=$(grep -c 'X-P46-Probe\|X-Robots-Tag: noindex' "$b" 2>/dev/null); log "c [$1] GET $2 -> $st | X-Robots-Tag: ${xr:-<none>} | X-P46-Probe: ${pr:-<none>} | type: ${ct:-?} | body is the _headers text: $([ "${lit:-0}" -gt 0 ] && echo YES || echo no)"
}
serve(){ # $1 label, $2 env
  ( cd "$APP" && exec env -u CLOUDFLARE_ENV "$WR" dev --env "$2" --ip 127.0.0.1 --port "$PORT" --inspector-port 0 \
      --persist-to "$ROOT/state" --var BETTER_AUTH_SECRET:probe-fake-not-a-secret-0000000000000000 ) > "$EVID/c-dev-$1.log" 2>&1 &
  DEV_PID=$!
  for _ in $(seq 120); do curl -s -o /dev/null --max-time 2 "http://127.0.0.1:$PORT/favicon.ico" && break; sleep 0.5; done
  log "c [$1] wrangler dev up: $(strip < "$EVID/c-dev-$1.log" | grep -m1 -oE 'Using redirected[^.]*|Ready on [^ ]*' | tr '\n' ' ')"
  local js; js=$(cd "$APP/build/client" && ls assets/*.js | head -1)
  for p in /favicon.ico "/$js" /_headers "/_headers?x=1" /%5Fheaders /assets/_headers /_headersx /login /p46-no-such-page; do probe_get "$1" "$p"; done
  kill $DEV_PID; wait $DEV_PID 2>/dev/null; DEV_PID=
  for _ in $(seq 40); do lsof -ti tcp:"$PORT" -sTCP:LISTEN >/dev/null 2>&1 || break; sleep 0.25; done
}
log ""; log "## (c) wrangler dev, staging build + D18 _headers"
[ -n "$(lsof -ti tcp:"$PORT" -sTCP:LISTEN 2>/dev/null)" ] && { log "FAIL port $PORT busy"; exit 1; }
serve staging staging
log ""; log "## (c) control: production build, no _headers"
build_env "$APP" production control || { log "FAIL production build"; exit 1; }
[ -e "$APP/build/client/_headers" ] && log "control FAIL production build has _headers" || log "control: production build has no build/client/_headers"
serve production production
log ""; log "stub saw (whole run): $(sort -u "$STUB_LOG" | tr '\n' ' ')"
log "done $(date -u +%FT%TZ)"

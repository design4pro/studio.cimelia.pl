#!/bin/bash -p
# P30-live (plan docs/plans/studio-staging-appendix.md A8, A7 Y8; probes P30/P48 in RESULTS-T6.md).
# Question: what exactly does wrangler 4.170.0 print when a token scoped to Worker cimelia-inventory-staging
# (Individual Workers Editor + account D1 Write) runs `deployments list --env production` (Worker cimelia-inventory)?
# secret-pipe.sh's classify must recognise that text as auth-refused; today it prints `fail cross-production other`.
#
# Usage, from the studio checkout root, after copying the staging token to the clipboard:
#   e2e/staging/probes/p30-live-cross.sh
# Run it DIRECTLY (the `-p` shebang is checked). It runs `wrangler deployments list` for --env staging and
# --env production with the token and prints, per env: the exit code, every `[code: N]`, the first error lines,
# and the same for the wrangler log file. ALL printed text first goes through `redact`: a line holding the token
# (fixed-string compare in bash, or its first/last 8 chars) is dropped, then every run of 20+ chars from
# [A-Za-z0-9_-] becomes <R>. The token is never printed, never in argv, never in a file, never exported except as
# CLOUDFLARE_API_TOKEN in the scrubbed wrangler child. Writes only under one mktemp -d dir, removed on exit.
# Once the start guards pass, the EXIT trap clears the clipboard and unsets T on every exit (shape failure included).
# A start refusal exits before the trap is set and leaves the clipboard as it is, on purpose, as secret-pipe.sh does
# (a token is shown once; nothing has read it yet). No gh call. Read-only API calls.
# bash 3.2 compatible.

# ---------------------------------------------------------------- start guards (as secret-pipe.sh)
{ case $- in *x*) set +x; traced=1;; *) traced=0;; esac; } 2>/dev/null
case $- in *p*) ;; *) printf 'fail start other (run it directly, not via bash)\n'; exit 1;; esac
set -uo pipefail
umask 077

start_refuse=0
[ -z "$(compgen -A function)" ] || start_refuse=1
seen_path=0
while IFS= read -r -d '' e; do
  n="${e%%=*}"
  case "$n" in
    PATH) seen_path=1 ;;
    BASH_FUNC_*|''|[0-9]*|*[!A-Za-z0-9_]*|SHELLOPTS|BASHOPTS) start_refuse=1 ;;
    BASH_ENV|ENV|T) [ -z "${e#*=}" ] || start_refuse=1 ;;
  esac
done < <(/usr/bin/env -0)
[ "$seen_path" = 1 ] || start_refuse=1
if [ "$start_refuse" = 1 ]; then printf 'fail start env\n'; exit 1; fi
unset T
unset BASH_ENV ENV

ACCOUNT_ID=6cfdf3b5143cddc631383a4c14736c3a

if [ "$traced" = 1 ] || [ -n "${WRANGLER_LOG+x}" ] || [ -n "${WRANGLER_LOG_SANITIZE+x}" ] || [ -n "${DEBUG+x}" ]; then
  printf 'fail start trace-or-log-var\n'; exit 1
fi
for v in CLOUDFLARE_API_BASE_URL CLOUDFLARE_ACCOUNT_ID WRANGLER_CACHE_DIR \
    CF_API_BASE_URL CF_ACCOUNT_ID CF_API_TOKEN CF_API_KEY CF_EMAIL CLOUDFLARE_API_KEY CLOUDFLARE_EMAIL \
    CLOUDFLARE_API_TOKEN HTTP_PROXY HTTPS_PROXY ALL_PROXY http_proxy https_proxy all_proxy \
    NODE_OPTIONS NODE_EXTRA_CA_CERTS NODE_TLS_REJECT_UNAUTHORIZED; do
  if [ -n "${!v:-}" ]; then printf 'fail start var-set\n'; exit 1; fi
done
[ "$#" -eq 0 ] || { printf 'fail start args\n'; exit 1; }
if [ ! -x ./node_modules/.bin/wrangler ] || [ ! -f wrangler.jsonc ]; then printf 'fail start missing (run from studio root)\n'; exit 1; fi
if [ -e wrangler.json ] || [ -L wrangler.json ] || [ -e wrangler.toml ] || [ -L wrangler.toml ]; then
  printf 'fail start second-config\n'; exit 1
fi

WORK="$(mktemp -d)"
cleanup(){
  unset T
  rm -rf "$WORK"
  pbcopy < /dev/null > /dev/null 2>&1 || true
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

# ---------------------------------------------------------------- helpers
# redact: stdin -> stdout. Drops any line holding T (or, for a T of 16+ chars, its first or last 8 chars), then
# replaces every run of 20+ chars from [A-Za-z0-9_-] with <R>. The compare is bash `case` with a quoted pattern
# (a fixed string; T is never an argv of any command). sed sees only lines already free of T.
redact(){
  local line h t
  h=""; t=""
  if [ "${#T}" -ge 16 ]; then h="${T:0:8}"; t="${T: -8}"; fi
  while IFS= read -r line || [ -n "$line" ]; do
    if [ -n "$T" ]; then case "$line" in *"$T"*) continue;; esac; fi
    if [ -n "$h" ]; then case "$line" in *"$h"*|*"$t"*) continue;; esac; fi
    printf '%s\n' "$line"
  done | LC_ALL=C sed -E 's/[A-Za-z0-9_-]{20,}/<R>/g'
}

# strip_ansi: removes ESC [ ... <letter> sequences. Runs only on text that already went through redact.
ESC="$(printf '\033')"
strip_ansi(){ LC_ALL=C sed -E "s/${ESC}\[[0-9;]*[A-Za-z]//g"; }

scrub(){
  while IFS= read -r sv; do
    case "$sv" in PATH|HOME|USER|LOGNAME|TMPDIR|LANG|TERM) ;; *) unset "$sv" 2>/dev/null || exit 1 ;; esac
  done < <(compgen -e)
}

# report <label>: reads redacted text on stdin, prints codes and the first error lines.
report(){
  local label="$1" text
  text="$(cat)"
  printf '  %s codes: %s\n' "$label" "$(printf '%s\n' "$text" | grep -oE '\[code: [0-9]+\]' | tr '\n' ' ')"
  printf '  %s first error lines:\n' "$label"
  printf '%s\n' "$text" | grep -iE 'error|✘|\[code:|not found|unauthori|forbidden|permission|denied|HTTP [0-9]{3}' \
    | head -n 8 | sed 's/^/    | /'
}

# ---------------------------------------------------------------- token (one clipboard read)
T="$(pbpaste 2>/dev/null | tr -d '\r\n')" || T=""
# Shape check as secret-pipe.sh. An empty T would make wrangler fall back to the local OAuth login, which would
# answer with the user's own rights, not the token's: refuse.
if ! printf %s "$T" | grep -Eqx '[A-Za-z0-9_-]{40,64}'; then printf 'fail shape (clipboard is not a 40-64 char token)\n'; exit 1; fi
printf 'ok shape (length %s)\n' "${#T}"

# Filter self-check on every run: a line holding T must vanish; a 20+ run must become <R>; a near miss stays.
probe_out="$( { printf 'before%safter\n' "$T"; printf 'keep [code: 10000] abcdefghijklmnopqrstu x\n'; printf 'short_run_19_chars_\n'; } | redact )"
expected='keep [code: 10000] <R> x
short_run_19_chars_'
if [ "$probe_out" = "$expected" ]; then printf 'ok redact-selfcheck\n'; else printf 'fail redact-selfcheck\n'; exit 1; fi

# ---------------------------------------------------------------- the two calls
for envname in staging production; do
  logdir="$WORK/log-$envname"
  mkdir "$logdir"
  out="$( ( scrub; CLOUDFLARE_API_TOKEN="$T" CLOUDFLARE_ACCOUNT_ID="$ACCOUNT_ID" WRANGLER_LOG_PATH="$logdir" \
      WRANGLER_SEND_METRICS=false exec ./node_modules/.bin/wrangler deployments list --env "$envname" \
      --config wrangler.jsonc --env-file /dev/null ) 2>&1 )"
  rc=$?
  printf '== env %s: exit %s\n' "$envname" "$rc"
  printf '%s\n' "$out" | redact | report output
  if [ "$rc" -ne 0 ]; then
    printf '  output, all lines (redacted, ANSI stripped, max 60):\n'
    printf '%s\n' "$out" | redact | strip_ansi | head -n 60 | sed 's/^/    > /'
  fi
  nlog=0
  for f in "$logdir"/*; do
    [ -f "$f" ] || continue
    nlog=$((nlog + 1))
    redact < "$f" | report "log#$nlog"
    printf '  log#%s response/status lines:\n' "$nlog"
    redact < "$f" | strip_ansi | grep -E 'CF API RESPONSE|status|[0-9]{3} ' | sed 's/^/    ~ /'
    printf '  log#%s CF API response bodies (redacted, ANSI stripped, no cap):\n' "$nlog"
    redact < "$f" | strip_ansi | awk '/START CF API RESPONSE/ {b=1} b {print} /END CF API RESPONSE/ {b=0}' | sed 's/^/    = /'
    if [ "$rc" -ne 0 ]; then
      printf '  log#%s all lines (redacted, ANSI stripped, max 60):\n' "$nlog"
      redact < "$f" | strip_ansi | head -n 60 | sed 's/^/    > /'
    fi
  done
  [ "$nlog" -gt 0 ] || printf '  no wrangler log file\n'
  unset out
done

# ---------------------------------------------------------------- direct API call (raw response body)
# The header reaches curl only on stdin (`-H @-`, curl >= 7.55); T is never on argv. `-q` first: no .curlrc. Runs in
# scrub, so no proxy or CURL_* variable applies. /usr/bin/curl is an absolute path (PATH does not choose it).
for w in cimelia-inventory-staging cimelia-inventory; do
  printf '== direct API: workers/scripts/%s/deployments\n' "$w"
  printf 'Authorization: Bearer %s\n' "$T" \
    | ( scrub; exec /usr/bin/curl -q -sS --proto =https -H @- -w '\nHTTP %{http_code}\n' \
        "https://api.cloudflare.com/client/v4/accounts/$ACCOUNT_ID/workers/scripts/$w/deployments" ) 2>&1 \
    | redact | strip_ansi | sed 's/^/    $ /'
done
exit 0

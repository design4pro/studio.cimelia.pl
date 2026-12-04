#!/bin/bash -p
# secret-pipe.sh: puts one secret where it belongs without the value ever touching stdout, stderr, a file,
# argv or an exported variable (plan docs/plans/studio-staging.md §9 Y6, Y8, Y8b; App. A8). List L. Tested by T10
# (e2e/staging/setup/secret-pipe.test.sh).
#
# Usage, from the studio checkout root (nothing else is a valid call):
#   e2e/staging/setup/secret-pipe.sh auth-secret staging
#   e2e/staging/setup/secret-pipe.sh cf-token <staging|production>
# Run it DIRECTLY as above, never as `bash secret-pipe.sh`: the shebang `#!/bin/bash -p` (absolute path, so PATH
# does not choose bash) is what stops bash from reading BASH_ENV and importing exported functions before line 1
# runs; a run through `bash` drops -p and is refused (review loop 3, finding 1).
#
# Output contract: every line is `ok <step>` or `fail <step> <class>`, fixed words only. Child stdout and stderr
# go only into `classify`, which prints class words. Exit 0 only when every step printed ok.
#
# Where a value goes: the generated auth secret flows openssl -> tr -> stdin of `wrangler secret put` (it is never in
# a variable). The token is read ONCE (pbpaste | tr) into the unexported shell variable T (review loop 1, finding 1:
# every check and the store see the same value), and flows from T by `printf %s "$T" |` only: -> grep -q (shape),
# -> CLOUDFLARE_API_TOKEN in the environment of the two `wrangler deployments list` calls only (A8 own/cross), and
# -> stdin of `gh secret set`. T is unset right after gh-set and in the EXIT trap.
# Every gh and wrangler child runs in a subshell that unexports every variable not on an allow-list (`scrub`,
# finding 3b); no `env -i`, so no value is ever on env(1)'s argv.
#
# bash 3.2 compatible (macOS /bin/bash).

# Refuse a traced shell first, silently: the group's stderr (where a trace of these lines would go) is dropped.
{ case $- in *x*) set +x; traced=1;; *) traced=0;; esac; } 2>/dev/null
# Review loop 3, finding 1 (b): without -p (`bash secret-pipe.sh ...`) bash has already run a BASH_ENV hook and
# imported exported functions, which would then run in place of builtins (printf) or in children. Refuse.
case $- in *p*) ;; *) printf 'fail start other\n'; exit 1;; esac
set -euo pipefail
umask 077

# Review loop 3, findings 1 (c) and 2. Under -p bash imports no function and ignores BASH_ENV, ENV and SHELLOPTS,
# but it still passes them to every child in the environment (probed in /bin/bash 3.2.57): an exported function
# (`BASH_FUNC_<name>%%=() {...}`, which `compgen -e` does not list) runs in wrangler's /bin/sh shim, BASH_ENV in any
# bash child, and SHELLOPTS=allexport in any bash child. So this reads the environment itself (/usr/bin/env -0, an
# absolute path, before any value exists) and refuses: any BASH_FUNC_ name or any name that is not an identifier
# (bash cannot unset it, so `scrub` could not keep it from gh and wrangler); SHELLOPTS or BASHOPTS that came in
# exported (bash sets SHELLOPTS itself but does not export it, so a normal run passes); a non-empty BASH_ENV, ENV or
# T (finding 3: only a non-empty value refuses, as for the other variables below; an empty one is unset here).
# The script defines no function before this point, so any function bash knows came from outside: refuse that too.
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
[ "$seen_path" = 1 ] || start_refuse=1   # no PATH entry seen: the listing failed, fail closed
if [ "$start_refuse" = 1 ]; then printf 'fail start other\n'; exit 1; fi
# Finding 2: T (the token variable below) must never be an exported variable from outside: an exported T keeps its
# export flag when the token is assigned to it, and grep and awk (not scrubbed) would get the token in their env.
unset T
unset BASH_ENV ENV

ok(){ printf 'ok %s\n' "$1"; }
fail(){ printf 'fail %s %s\n' "$1" "$2"; exit 1; }

ACCOUNT_ID=6cfdf3b5143cddc631383a4c14736c3a
GH_LOGIN=rafalwolak
REPO=design4pro/studio.cimelia.pl

if [ "$traced" = 1 ] || [ -n "${WRANGLER_LOG+x}" ] || [ -n "${WRANGLER_LOG_SANITIZE+x}" ] || [ -n "${DEBUG+x}" ]; then
  fail start other
fi
# Security re-check fix 3: variables that send wrangler to another API, account or cache stop the script (set and
# not empty; token_deployments sets its own CLOUDFLARE_ACCOUNT_ID literal per call).
if [ -n "${CLOUDFLARE_API_BASE_URL:-}" ] || [ -n "${CLOUDFLARE_ACCOUNT_ID:-}" ] || [ -n "${WRANGLER_CACHE_DIR:-}" ]; then
  fail start other
fi
# Review loop 1, findings 2 and 3a (layer a): the deprecated names wrangler 4.170.0 still reads (CF_*, cli.js
# :10044-10047, :28109-28111), other Cloudflare credentials, a CLOUDFLARE_API_TOKEN from outside, everything that
# points gh at another host or token, proxies and Node TLS/module settings. Set and not empty stops the script.
for v in CF_API_BASE_URL CF_ACCOUNT_ID CF_API_TOKEN CF_API_KEY CF_EMAIL CLOUDFLARE_API_KEY CLOUDFLARE_EMAIL \
    CLOUDFLARE_API_TOKEN GH_HOST GH_ENTERPRISE_TOKEN GITHUB_ENTERPRISE_TOKEN GH_TOKEN GITHUB_TOKEN \
    HTTP_PROXY HTTPS_PROXY ALL_PROXY http_proxy https_proxy all_proxy NODE_OPTIONS NODE_EXTRA_CA_CERTS NODE_TLS_REJECT_UNAUTHORIZED; do
  if [ -n "${!v:-}" ]; then fail start other; fi
done
# Layer b needs every exported name to be one bash can unset. A name that is not an identifier (`A.B`) or an exported
# function (`BASH_FUNC_x%%`) is refused by the environment check at the top, which reads the real environment:
# `compgen -e` does not list an exported function at all (review loop 3, finding 1, correcting loop 1's comment
# here). A readonly exported variable cannot be removed either: `scrub` fails closed on it.
[ "$#" -eq 2 ] || fail start other
MODE="$1"
TARGET="$2"
case "$MODE $TARGET" in
  "auth-secret staging") OTHER="" ;;
  "cf-token staging") OTHER=production ;;
  "cf-token production") OTHER=staging ;;
  *) fail start other ;;
esac
# Worker name per env: the A1.2 target table, which source-check holds wrangler.jsonc to (sourceProblems: effective
# name). Used only by the classifier's exact not-found text (security re-check fix 2).
worker_of(){ case "$1" in staging) printf cimelia-inventory-staging;; production) printf cimelia-inventory;; esac; }
if [ ! -x ./node_modules/.bin/wrangler ] || [ ! -f wrangler.jsonc ] || [ ! -f .github/scripts/wrangler-config-check.mjs ]; then
  fail start missing
fi
# Security re-check N2: wrangler also reads wrangler.json / wrangler.toml from the cwd, so a second config here could
# change where a secret goes. Stop before any tool runs. A wrangler.json in a PARENT folder is handled by
# `--config wrangler.jsonc` on every call (re-check fix 1; probe P48c: with --config wrangler reads that file only,
# with no parent search and no .wrangler/deploy redirect).
if [ -e wrangler.json ] || [ -L wrangler.json ] || [ -e wrangler.toml ] || [ -L wrangler.toml ]; then
  fail start other
fi

WRANGLER_LOG_PATH="$(mktemp -d)"
cleanup(){
  unset T
  rm -rf "$WRANGLER_LOG_PATH"
  if [ "$MODE" = cf-token ]; then pbcopy < /dev/null > /dev/null 2>&1 || true; fi
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
# GitHub's updated_at for the readback must not be older than this (second precision; a skewed clock fails safe).
SINCE="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
ok start

# ---------------------------------------------------------------- classifier
# Reads child output on stdin and prints two words: "<found|none> <auth-refused|not-found|other>".
# $1 names what counts as found, $2 the env the call targets (its Worker name makes the exact not-found text).
# Fixed patterns only; nothing it reads is printed.
classify(){
  local w; w="$(worker_of "${2:-}")"
  awk -v want="$1" -v since="$SINCE" -v nf1="Worker \"$w\" (env: ${2:-}) not found." -v nf2="Worker \"$w\" not found." -v w="$w" \
      -v r1="A request to the Cloudflare API (/accounts/6cfdf3b5143cddc631383a4c14736c3a/workers/scripts/$w/deployments) failed." '
    # P30-live (RESULTS-T6.md, 2026-12-04): a Worker-scoped token on the other env Worker gets HTTP 403, and wrangler
    # 4.170.0 prints no [code: N], only these two lines (the first coloured even when piped). auth-refused only when
    # both appear: the [ERROR] line ending in r1 (this env Worker, fixed string) and, after leading spaces, exactly
    # "No access to the specified resource.". ANSI is stripped into s for these two checks only.
    BEGIN { esc = sprintf("%c", 27) }
    { s = $0; gsub(esc "\\[[0-9;]*[A-Za-z]", "", s) }
    w != "" && length(s) >= length(r1) && substr(s, length(s) - length(r1) + 1) == r1 { r403a = 1 }
    { t = s; sub(/^ +/, "", t); if (t == "No access to the specified resource.") r403b = 1 }
    # Only the JSON account entry counts (`whoami --json` lists the accounts from the API, cli.js whoami ~:208017), not
    # the bare literal: since finding 4 the child env holds CLOUDFLARE_ACCOUNT_ID=<literal>, and an echo of it must
    # not pass the check (T10 "whoami shows another account").
    want == "account" && /"id"[ \t]*:[ \t]*"6cfdf3b5143cddc631383a4c14736c3a"/ { f = 1 }
    want == "login" && $0 == "rafalwolak" { f = 1 }
    want == "auth-secret-name" && /"name"[ \t]*:[ \t]*"BETTER_AUTH_SECRET"/ { f = 1 }
    want == "since" && /^[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]Z$/ && ($0 "") >= since { f = 1 }
    /\[code: 10000\]/ || /Authentication error/ { a = 1 }
    # wrangler 4.170.0 `secret list` turns API code 10007/10090 into `Worker "<name>" (env: <env>) not found.` (probe P48).
    # Only the Worker name of the env in $2 counts (re-check fix 2); the text without "(env: ...)" is the same UserError.
    /\[code: 10007\]/ || /HTTP 404/ || (w != "" && (index($0, nf1) || index($0, nf2))) { n = 1 }
    END { if (r403a && r403b) a = 1; c = a ? "auth-refused" : (n ? "not-found" : "other"); print (f ? "found" : "none") " " c }
  '
}

# run_step <want> <command...>: runs the command with stdout and stderr into classify only. The env whose Worker name
# the not-found text must hold is STEP_ENV if set, else TARGET.
# Sets RC (exit status), FOUND (found|none) and CLASS (auth-refused|not-found|other).
run_step(){
  local want="$1" words
  shift
  if words="$("$@" 2>&1 | classify "$want" "${STEP_ENV:-$TARGET}")"; then RC=0; else RC=$?; fi
  FOUND="${words%% *}"
  CLASS="${words##* }"
  case "$FOUND" in found|none) ;; *) FOUND=none ;; esac
  case "$CLASS" in auth-refused|not-found|other) ;; *) CLASS=other ;; esac
}

# expect_ok <step> <want> <command...>: ok when the command exits 0 (and, unless want is "-", its output had want).
expect_ok(){
  local step="$1" want="$2"
  shift 2
  run_step "$want" "$@"
  if [ "$RC" -ne 0 ]; then fail "$step" "$CLASS"; fi
  if [ "$want" != - ] && [ "$FOUND" != found ]; then fail "$step" other; fi
  ok "$step"
}

# ---------------------------------------------------------------- commands (D19: wrangler only through this form)
# --env-file /dev/null: no dotenv file in the cwd may set CLOUDFLARE_API_BASE_URL or the token (security review B1).
# It goes last on purpose: --env-file is a yargs array option and would swallow the positionals after it.
# --config wrangler.jsonc: wrangler otherwise searches every PARENT folder for wrangler.json first (re-check fix 1, P48c).
# scrub (review loop 1, finding 3b; probe P48d: gh's keychain login and wrangler's OAuth login both work with this
# allow-list): run inside a subshell right before `exec`. It unexports every variable except PATH HOME USER LOGNAME
# TMPDIR LANG TERM (CLOUDFLARE_ENV included), and fails the subshell when one cannot be removed (errexit is off inside
# run_step, hence the explicit exit). The script's own variables are then prefix assignments on `exec`, which set the
# child's environment with no argv. No `local`: a local loop variable would shadow an exported one of the same name.
scrub(){
  while IFS= read -r sv; do
    case "$sv" in PATH|HOME|USER|LOGNAME|TMPDIR|LANG|TERM) ;; *) unset "$sv" 2>/dev/null || exit 1 ;; esac
  done < <(compgen -e)
}
# CLOUDFLARE_ACCOUNT_ID pins the account in both modes (finding 4); WRANGLER_SEND_METRICS=false (finding 5).
wr(){ ( scrub; CLOUDFLARE_ACCOUNT_ID="$ACCOUNT_ID" WRANGLER_LOG_PATH="$WRANGLER_LOG_PATH" WRANGLER_SEND_METRICS=false exec ./node_modules/.bin/wrangler "$@" --config wrangler.jsonc --env-file /dev/null ); }
ghc(){ ( scrub; exec gh "$@" ); }
source_check(){ node .github/scripts/wrangler-config-check.mjs source "$TARGET"; }
put_auth_secret(){ openssl rand -base64 32 | tr -d '\n' | wr secret put BETTER_AUTH_SECRET --env staging; }
# The token (finding 1): read once into the unexported shell variable T (below). It leaves T only as
# `printf %s "$T" |` (printf is a builtin: never an argv, never a file) and as the prefix assignment
# `CLOUDFLARE_API_TOKEN="$T"` on the scrubbed `exec` of the two deployments list calls (that wrangler's env only).
token_shape(){ printf %s "$T" | grep -Eqx '[A-Za-z0-9_-]{40,64}'; }
token_deployments(){ ( scrub; CLOUDFLARE_API_TOKEN="$T" CLOUDFLARE_ACCOUNT_ID="$ACCOUNT_ID" WRANGLER_LOG_PATH="$WRANGLER_LOG_PATH" WRANGLER_SEND_METRICS=false exec ./node_modules/.bin/wrangler deployments list --env "$1" --config wrangler.jsonc --env-file /dev/null ); }
token_gh_set(){ printf %s "$T" | ghc secret set CLOUDFLARE_API_TOKEN --env "$TARGET" --repo "$REPO"; }

expect_ok source-check - source_check

if [ "$MODE" = auth-secret ]; then
  expect_ok whoami account wr whoami --json --env staging

  # pre-secret: ok when the Worker does not exist yet (10007) or has no BETTER_AUTH_SECRET.
  run_step auth-secret-name wr secret list --format json --env staging
  if [ "$RC" -eq 0 ]; then
    [ "$FOUND" = none ] || fail pre-secret exists
  elif [ "$CLASS" != not-found ]; then
    fail pre-secret "$CLASS"
  fi
  ok pre-secret

  expect_ok put - put_auth_secret

  run_step auth-secret-name wr secret list --format json --env staging
  [ "$RC" -eq 0 ] || fail readback "$CLASS"
  [ "$FOUND" = found ] || fail readback missing
  ok readback
  exit 0
fi

# cf-token <TARGET>
expect_ok login login ghc api user --jq .login
expect_ok env-exists - ghc api "repos/$REPO/environments/$TARGET"

# The only clipboard read. A failed read leaves T empty, which fails the shape check. The clipboard is not cleared on
# a refusal at start (finding 6, on purpose: the dashboard shows a token once).
T="$(pbpaste 2>/dev/null | tr -d '\r\n')" || T=""
run_step - token_shape
[ "$RC" -eq 0 ] || fail shape shape
ok shape

expect_ok "own-$TARGET" - token_deployments "$TARGET"

# The token must be refused on the other environment's Worker; not-found is not a pass (P30).
STEP_ENV="$OTHER" run_step - token_deployments "$OTHER"
if [ "$RC" -eq 0 ]; then fail "cross-$OTHER" other; fi
[ "$CLASS" = auth-refused ] || fail "cross-$OTHER" "$CLASS"
ok "cross-$OTHER"

expect_ok gh-set - token_gh_set
unset T
expect_ok gh-readback since ghc api "repos/$REPO/environments/$TARGET/secrets/CLOUDFLARE_API_TOKEN" --jq .updated_at
expect_ok clipboard-cleared - pbcopy < /dev/null
exit 0

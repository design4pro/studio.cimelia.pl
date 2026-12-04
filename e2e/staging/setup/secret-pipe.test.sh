#!/usr/bin/env bash
# T10 (plan docs/plans/studio-staging.md §6.1 T10, acceptance A29, probe P57; App. A8). List L.
# Tests e2e/staging/setup/secret-pipe.sh through its only interface:
#   secret-pipe.sh auth-secret staging | secret-pipe.sh cf-token <staging|production>
# LOCAL ONLY. Nothing here talks to Cloudflare or GitHub: every tool the script may call is a noisy stub.
#
# How: each case builds a fresh fake checkout root under a mktemp dir (outside studio/) holding
#   - a copy of the script at e2e/staging/setup/secret-pipe.sh, wrangler.jsonc and package.json,
#   - ./node_modules/.bin/wrangler                 -> the stub (the only wrangler the script may run, D19),
#   - .github/scripts/wrangler-config-check.mjs    -> a stub source check (T10_SOURCE_CHECK=fail fails it),
# and puts stubs for gh, openssl, pbpaste, pbcopy, plus a PATH `wrangler` and `pnpm` that must never run, first
# on PATH. Every stub records its argv, env and stdin in a sink outside the root and ECHOES THEM BACK (argv, stdin
# and the full env, to stderr always and to stdout where the output is not parsed), so a script that lets child
# output through prints the canary. The script runs under `env -i` with a fresh HOME and TMPDIR.
#
# Checks per case: exit code; every line of stdout+stderr is `ok <step>` or `fail <step> <class>` (A8 vocabulary);
# no line holds the canary or a 12-char slice of it; no file left in the root, HOME or TMPDIR holds it; each
# WRANGLER_LOG_PATH a wrangler call saw is gone at exit (the stub writes its stdin there, as a debug log would);
# the canary reaches the sink only on the stdin of `wrangler secret put` / `gh secret set` (once) or in
# CLOUDFLARE_API_TOKEN of a `wrangler deployments list` env (Y8b); every wrangler call drops CLOUDFLARE_ENV and
# names `--env`; no PATH wrangler, no pnpm.
# Review loop 1 (2026-12-04): the stubs read their settings from "$T10_SINK/config", not from the environment, so
# each recorded child env is exactly what the script passed: gh and wrangler children hold only the allow-list plus
# the script's own variables; no canary is on any child's argv (an `env` stub records env(1)'s argv too); pbpaste runs
# once, and a clipboard that changes after read N does not matter; the start guard refuses the review's variable list
# and exported names bash cannot unset.
# Review loop 3 (2026-12-04): cases run the script DIRECTLY (its `#!/bin/bash -p` shebang applies; the runbook form),
# except the ones that name an interpreter on purpose (`bash`, `bash -x`, `/bin/bash -p[ -x]`). New cases: a valid
# exported `uname` and `printf` function, BASH_ENV and ENV hook files, SHELLOPTS=allexport, an exported T and a run
# through `bash` all give `fail start other` with no hook run anywhere; every stub runs `uname -a` (as wrangler's sh
# shim), and grep/awk/tr are recorded by pass-throughs, so no child may hold T, a hook variable or a BASH_FUNC_ entry.
#
# Stub assumptions (the script is not written yet; adjust the stub, never the checks, if 6b picks other forms):
#   gh api user [--jq .login]; gh api repos/R/environments/<e>; gh secret set CLOUDFLARE_API_TOKEN --env <e> --repo R;
#   gh-readback through `gh api repos/R/environments/<e>/secrets/CLOUDFLARE_API_TOKEN [--jq .updated_at]` or
#   `gh secret list --env <e> --repo R [--json name,updatedAt]`; wrangler whoami [--json]; wrangler secret list
#   [--format json]. Lint (A8): rules over the script text, each with a near miss in lint_selftest.
#
# Usage (from the studio root): e2e/staging/setup/secret-pipe.test.sh   (or `bash ...`: this file needs no -p)
#   T10_SCRIPT=<abs path> runs the cases against another copy of the script (for checking this test itself).
# Exit 0 only when every check passes. Today it is red: secret-pipe.sh is step 6b's (App. A8, owner tester).
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd -P)"
STUDIO="$(cd "$HERE/../../.." && pwd -P)"
SCRIPT="${T10_SCRIPT:-$HERE/secret-pipe.sh}"
ACCOUNT_ID=6cfdf3b5143cddc631383a4c14736c3a   # plan §9 common rules
GH_LOGIN=rafalwolak
REPO=design4pro/studio.cimelia.pl
CANARY_SECRET='T10xCanaryAuthSecretValue0000000000000000Q='   # what the openssl stub "generates"
CANARY_TOKEN='T10xCanaryCfTokenValue_000000000000000000000000'  # 47 chars of [A-Za-z0-9_-]
CANARY_SWAP='T10xCanarySwapTokenValue_0000000000000000000000'  # 47 chars; the clipboard after a switch (TOCTOU)
NODE_DIR="$(dirname "$(command -v node)")"

WORK="$(mktemp -d "${TMPDIR:-/tmp}/t10.XXXXXX")"; WORK="$(cd "$WORK" && pwd -P)"
case "$WORK/" in "$STUDIO"/*) echo "REFUSED: scratch dir $WORK is inside studio/" >&2; exit 2;; esac
trap 'rm -rf "$WORK"' EXIT

PASSED=0; FAILED=0
pass(){ PASSED=$((PASSED + 1)); printf 'PASS %s\n' "$1"; }
failc(){ FAILED=$((FAILED + 1)); printf 'FAIL %s: %s\n' "$1" "$2"; }
check(){ local name="$1" why="$2"; shift 2; if "$@"; then pass "$name"; else failc "$name" "$why"; fi; }

# ------------------------------------------------------------------ lint (A8 "Lint (part of T10)")
# Prints "<line>: <rule>" per problem; comments are ignored. Interpretations (plan text is literal, see coverage):
# - "no echo/printf of a variable": echo with any `$`; printf with a named variable or `$(` anywhere in its
#   arguments. Positional parameters (`$1`, `$*`) stay allowed, so a `say ok put` helper can print step words.
# - "no WRANGLER_LOG": no assignment or export of WRANGLER_LOG / WRANGLER_LOG_SANITIZE (the script must still
#   test that they are unset, and must set WRANGLER_LOG_PATH).
# - "no >/>> on a line that runs openssl, pbpaste or secret": `2>&1`, `>&2` and `>/dev/null` are not file redirects.
# - The token variable T (review loop 1, finding 1): only three forms may name it. The single read
#   `T="$(pbpaste 2>/dev/null | tr -d '\r\n')" || T=""`, the feed `printf %s "$T" |` (printf is a builtin, so the
#   value is never in argv; the pipe means never a file), the prefix assignment `( scrub; CLOUDFLARE_API_TOKEN="$T" `
#   on a line that execs ./node_modules/.bin/wrangler (that child's env only; coordinator's Q21 correction: never on
#   env(1)'s argv) and `unset T`. Any other `$T`, `${T`, `T=`, `export T`,
#   `declare`/`local`/`readonly`/`typeset` of T is flagged. pbpaste may run on one line only. A text that reads T
#   must hold `unset T` at least twice (after gh-set and in the EXIT cleanup).
lint_text(){
  awk '
    NR == 1 && /^#!/ { next }
    /^[ \t]*#/ { next }
    { l = $0; sub(/[ \t]#[^"\047]*$/, "", l) }
    match(l, /(^|[^A-Za-z0-9_-])pbpaste([^A-Za-z0-9_-]|$)/) { npaste++ }
    index(l, "T=\"$(pbpaste 2>/dev/null | tr -d \047\\r\\n\047)\" || T=\"\"") { readsT = 1 }
    match(l, /(^|[^A-Za-z0-9_])unset[ \t]+T([ \t;]|$)/) { nunset++ }
    {
      t = l
      gsub(/T="\$\(pbpaste 2>\/dev\/null \| tr -d \047\\r\\n\047\)" \|\| T=""/, "", t)
      gsub(/printf %s "\$T" \|/, "", t)
      if (index(t, "exec ./node_modules/.bin/wrangler ")) gsub(/\( scrub; CLOUDFLARE_API_TOKEN="\$T" /, "( scrub; ", t)
      gsub(/(^|[^A-Za-z0-9_])unset[ \t]+T([ \t;]|$)/, " ", t)
      if (match(t, /\$\{?T([^A-Za-z0-9_]|$)/) || match(t, /(^|[^A-Za-z0-9_$])T\+?=/) ||
          match(t, /(export|declare|local|readonly|typeset)[ \t]+(-[A-Za-z]+[ \t]+)*([^;|&]*[ \t])?T([ \t;=]|$)/))
        print NR ": token variable T used outside the three allowed forms"
      l2 = l; gsub(/printf %s "\$T" \|/, "", l2); l = l2
    }
    match(l, /(^|[^A-Za-z0-9_.-])echo([ \t][^;|&]*)?\$/)               { print NR ": echo of a variable" }
    match(l, /(^|[^A-Za-z0-9_.-])printf[ \t][^;|&]*(\$\{?[A-Za-z_]|\$\()/) { print NR ": printf of a variable" }
    match(l, /(^|[^A-Za-z0-9_.-])tee([ \t]|$)/)                       { print NR ": tee" }
    match(l, /--body([= \t]|$)/)                                      { print NR ": --body" }
    match(l, /[^[ \t][ \t]+-b( |$)/)                                  { print NR ": -b" }
    match(l, /(^|[^A-Za-z0-9_])set[ \t]+-[A-Za-z]*x/) || match(l, /set[ \t]+-o[ \t]+xtrace/) { print NR ": set -x" }
    match(l, /bash[ \t]+-[A-Za-z]*x/)                                 { print NR ": bash -x" }
    match(l, /WRANGLER_LOG(_SANITIZE)?=/) || match(l, /export[ \t]+WRANGLER_LOG(_SANITIZE)?([ \t]|$)/) { print NR ": sets WRANGLER_LOG" }
    match(l, /(^|[^A-Za-z0-9_-])(openssl|pbpaste|secret)([^A-Za-z0-9_-]|$)/) || index($0, "\"$T\"") {
      r = l; gsub(/[0-9]?>&[0-9-]+/, "", r); gsub(/[0-9]?>[ \t]*\/dev\/null/, "", r)
      if (index(r, ">")) print NR ": redirect on a line that runs openssl, pbpaste or secret"
    }
    END {
      if (npaste > 1) print "END: pbpaste runs on " npaste " lines (read the clipboard once)"
      if (readsT && nunset < 2) print "END: T is read but unset only " (nunset + 0) " time(s) (after gh-set and in cleanup)"
    }
  ' "$1"
}

lint_selftest(){
  local f="$WORK/lint-case" bad good
  bad=(
    'echo "$token"' 'echo ok $x' "printf '%s\\n' \"\$val\"" 'printf "$x"' "printf '%s' \"\$(pbpaste)\""
    'some_cmd | tee out.log' 'gh secret set X --body "v"' 'gh secret set X -b v' 'set -x' 'set -euxo pipefail'
    'set -o xtrace' 'bash -x ./x.sh' 'export WRANGLER_LOG=debug' 'WRANGLER_LOG_SANITIZE=false wrangler x'
    'openssl rand -base64 32 > s.txt' 'pbpaste >> clip.txt' 'wrangler secret put X 2>&1 > put.log'
  )
  good=(
    "printf '%s\\n' \"ok start\"" "printf 'ok %s\\n' \"\$1\"" "printf 'fail %s %s\\n' \"\$1\" \"\$2\"" 'echo ok'
    '# echo "$x" and tee in a comment' 'steeple=1' 'set -euo pipefail' 'case $- in *x*) refuse;; esac'
    'WRANGLER_LOG_PATH="$(mktemp -d)"' '[ -n "${WRANGLER_LOG+x}" ] && refuse' 'env -u WRANGLER_LOG true'
    "openssl rand -base64 32 | tr -d '\\n' | ./node_modules/.bin/wrangler secret put X --env staging 2>&1 | classify"
    'pbcopy < /dev/null' 'wrangler secret list --format json 2>/dev/null | names' 'pbpaste | gh secret set X 2>&1 >&2'
    'grep -Eqx "[A-Za-z0-9_-]{40,64}"' 'x --bodyless' '[ -b /dev/disk0 ] || true'
    # token variable T (review loop 1, finding 1): the allowed forms, and names that only start with T
    'printf %s "$T" | gh secret set X --env staging --repo R 2>&1 | classify'
    '( scrub; CLOUDFLARE_API_TOKEN="$T" A=1 exec ./node_modules/.bin/wrangler deployments list --env "$1" --env-file /dev/null ); }'
    'unset T' 'cleanup(){ rm -rf "$D"; unset T; }' 'gh api "repos/$REPO/environments/$TARGET"' 'TARGET="$2"' 'OUT=1; TT=2'
    'STEP_ENV="$OTHER" run_step - x' 'trap "exit 1" HUP INT TERM' '[ "$RC" -eq 0 ]'
    $'T="$(pbpaste 2>/dev/null | tr -d \'\\r\\n\')" || T=""\nunset T\nunset T'
  )
  # Multi-line bad cases for the whole-text rules (one pbpaste line; two unsets when T is read).
  bad+=(
    $'a="$(pbpaste)"\nb="$(pbpaste)"'
    $'T="$(pbpaste 2>/dev/null | tr -d \'\\r\\n\')" || T=""\nunset T'
    $'T="$(pbpaste 2>/dev/null | tr -d \'\\r\\n\')" || T=""'
  )
  # Single-line bad cases for T.
  bad+=(
    'export T' 'echo "$T"' 'printf %s "$T"' "printf '%s' \"\$T\" | gh secret set X" 'printf %s "$T" > tok' 'printf %s "$T" | cat > tok'
    'gh secret set X --body "$T"' 'curl -H "Authorization: Bearer $T" u' 'CLOUDFLARE_API_TOKEN="$T" wrangler x' 'X="${T}"'
    'T="$(pbpaste)"' 'T=$(pbpaste | tr -d "\n")' 'T=abc' 'local -x T' 'declare -x T=1' 'readonly T' 'export PATH T'
    'cmd "$T"' 'env -i A=1 CLOUDFLARE_API_TOKEN="$T" w' 'T+=x' '( scrub; CLOUDFLARE_API_TOKEN="$T" exec gh x )'
    'CLOUDFLARE_API_TOKEN="$T" exec ./node_modules/.bin/wrangler x' '( CLOUDFLARE_API_TOKEN="$T" exec ./node_modules/.bin/wrangler x )'
  )
  local s out
  for s in "${bad[@]}"; do printf '%s\n' "$s" > "$f"; out="$(lint_text "$f")"
    check "lint flags: $s" "no rule fired" test -n "$out"; done
  for s in "${good[@]}"; do printf '%s\n' "$s" > "$f"; out="$(lint_text "$f")"
    check "lint near miss passes: $s" "fired: $out" test -z "$out"; done
}

# ------------------------------------------------------------------ the noisy stub (one file, dispatched by name)
write_stub(){
  # The sink path is baked into the stub and the case settings come from "$T10_SINK/config" (written by run), never
  # from the environment: secret-pipe.sh runs gh and wrangler under `env -i` with an allow-list (review loop 1,
  # finding 3b), so a stub's recorded env holds exactly what the script passed and nothing T10 put there.
  { printf '#!/usr/bin/env bash\nT10_SINK=%q\n. "$T10_SINK/config"\n' "$WORK/case/sink"; cat <<'STUB'
# T10 noisy stub. Records argv/env/stdin to $T10_SINK and echoes them back.
case "$0" in */node_modules/.bin/wrangler) me=wrangler;; */bin/wrangler) me=path-wrangler;; *) me="$(basename "$0")";; esac
# The counter is taken under a mkdir lock: stubs in one pipeline (pbpaste | tr | gh secret set) run at once, and an
# unlocked read could see the file mid-write and restart the numbering (seen once as a false clipboard failure).
until mkdir "$T10_SINK/seq.lock" 2>/dev/null; do :; done
seqf="$T10_SINK/seq"; n=$(( $(cat "$seqf" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$seqf"; rmdir "$T10_SINK/seq.lock"
d="$T10_SINK/calls/$(printf %03d "$n")-$me"; mkdir -p "$d"
printf '%s\n' "$@" > "$d/argv"; /usr/bin/env > "$d/env"; pwd > "$d/cwd"
# env(1) is recorded (its argv is what `ps` shows) and then runs for real, leaving stdin to the command it starts.
[ "$me" = env ] && { : > "$d/stdin"; exec /usr/bin/env "$@"; }
# As wrangler's ./node_modules/.bin shim (a /bin/sh script: case `uname -a` in *CYGWIN*...), every stub runs uname, so
# an exported `uname` function that reaches a child runs there with the child's environment (review loop 3, finding 1).
case "$(uname -a 2>/dev/null)" in *CYGWIN*) ;; esac
if [ -t 0 ]; then : > "$d/stdin"; else cat > "$d/stdin"; fi
noise(){ echo "STUB $me argv: $*"; echo "STUB $me stdin: $(cat "$d/stdin")"; /usr/bin/env | sed 's/^/STUB env: /'; }
loud(){ noise "$@"; noise "$@" >&2; }
quiet(){ noise "$@" >&2; }
args=" $* "; envof(){ local p=""; while [ $# -gt 0 ]; do [ "$1" = --env ] && p="${2-}"; shift; done; printf '%s' "$p"; }
now(){ date -u +%Y-%m-%dT%H:%M:%SZ; }
case "$me" in
  openssl) quiet "$@"; case "$1" in rand) cat "$T10_SINK/openssl-rand"; echo;; *) exit 1;; esac;;
  # T10_CLIP_SWITCH_AFTER=N: reads after the N-th return clipboard2 (TOCTOU, review loop 1 finding 1).
  pbpaste) quiet "$@"; k=$(( $(cat "$T10_SINK/pbpaste-n" 2>/dev/null || echo 0) + 1 )); echo "$k" > "$T10_SINK/pbpaste-n"
    if [ -n "${T10_CLIP_SWITCH_AFTER:-}" ] && [ "$k" -gt "$T10_CLIP_SWITCH_AFTER" ]; then cat "$T10_SINK/clipboard2"; else cat "$T10_SINK/clipboard"; fi;;
  pbcopy)  loud "$@"; [ -s "$d/stdin" ] || touch "$T10_SINK/clipboard-cleared-$n";;
  gh)
    case "$args" in
      " api user "*) quiet "$@"; case "$args" in *" --jq "*) echo "$T10_GH_LOGIN";; *) echo "{\"login\":\"$T10_GH_LOGIN\",\"id\":1}";; esac;;
      *"/secrets/CLOUDFLARE_API_TOKEN"*) quiet "$@"; u="$(cat "$T10_SINK/gh-updated" 2>/dev/null || echo 2020-01-01T00:00:00Z)"
        case "$args" in *" --jq "*) echo "$u";; *) echo "{\"name\":\"CLOUDFLARE_API_TOKEN\",\"created_at\":\"2020-01-01T00:00:00Z\",\"updated_at\":\"$u\"}";; esac;;
      " api repos/$T10_REPO/environments/"*) quiet "$@"; e="${2##*/}"
        case ",$T10_GH_ENVS," in *",$e,"*) echo "{\"name\":\"$e\"}";; *) echo '{"message":"Not Found","status":"404"}'; echo "gh: Not Found (HTTP 404)" >&2; exit 1;; esac;;
      " secret set "*) loud "$@"; [ "${T10_GH_SET:-ok}" = ok ] || exit 1
        if [ "${T10_GH_STALE:-}" = 1 ]; then echo 2020-01-01T00:00:00Z; else now; fi > "$T10_SINK/gh-updated"; echo "✓ Set Actions secret";;
      " secret list "*) quiet "$@"; u="$(cat "$T10_SINK/gh-updated" 2>/dev/null || echo 2020-01-01T00:00:00Z)"
        case "$args" in *" --json "*) echo "[{\"name\":\"CLOUDFLARE_API_TOKEN\",\"updatedAt\":\"$u\"}]";; *) printf 'CLOUDFLARE_API_TOKEN\t%s\n' "$u";; esac;;
      *) loud "$@"; exit 1;;
    esac;;
  wrangler)
    [ -n "${WRANGLER_LOG_PATH-}" ] && [ -d "$WRANGLER_LOG_PATH" ] && cp "$d/stdin" "$WRANGLER_LOG_PATH/wrangler-$n.log" && /usr/bin/env > "$WRANGLER_LOG_PATH/wrangler-$n.env"
    e="$(envof "$@")"
    # Which config file wrangler 4.170.0 would read (cli.js resolveWranglerConfigPath / findWranglerConfig, :3236-3250;
    # P48c ran it): `--config <p>` (or `-c`, `--config=<p>`) is used as given, relative to the cwd, with no parent
    # search and no .wrangler/deploy redirect; without it, wrangler.json is searched in the cwd AND EVERY PARENT before
    # wrangler.jsonc, then wrangler.toml (empathic find-up, files only). Recorded in $d/config.
    cfg=""; prev=""; for a in "$@"; do case "$prev" in --config|-c) cfg="$a";; esac; case "$a" in --config=*) cfg="${a#--config=}";; esac; prev="$a"; done
    if [ -n "$cfg" ]; then case "$cfg" in /*) ;; *) cfg="$PWD/$cfg";; esac
    else for f in wrangler.json wrangler.jsonc wrangler.toml; do p="$PWD"
        while :; do [ -f "$p/$f" ] && { cfg="$p/$f"; break 2; }; [ "$p" = / ] && break; p="$(dirname "$p")"; done; done; fi
    printf '%s\n' "${cfg:-none}" > "$d/config"
    case "$args" in
      " whoami "*) quiet "$@"; case "$args" in *" --json "*) echo "{\"loggedIn\":true,\"accounts\":[{\"id\":\"$T10_ACCOUNT\",\"name\":\"stub\"}]}";;
        *) printf 'You are logged in with an API Token.\n| Account Name | Account ID |\n| stub | %s |\n' "$T10_ACCOUNT";; esac;;
      " secret list "*) quiet "$@"
        # T10_WORKER_MISSING picks what `secret list` prints for a missing Worker:
        #   1     wrangler 4.170.0 (cli.js secretListCommand turns API code 10007/10090 into a UserError; probe P48 case G)
        #   noenv the same UserError without --env (no "(env: ...)" part)
        #   code  the older API form with "[code: 10007]" (other wrangler paths may still print it)
        #   route, found, nodot  near misses that must stay "other": "Route not found.", 'Worker "x" found.',
        #         'Worker "x" (env: staging) not found' with no closing dot
        #   x, prodname, otherenv  near misses for the exact name (security re-check, fix 2): 'Worker "x" not found.',
        #         the production Worker's name, and the staging name with "(env: production)"
        if [ -n "${T10_WORKER_MISSING:-}" ] && [ ! -e "$T10_SINK/put-done" ]; then
          case "$T10_WORKER_MISSING" in
            1) printf '✘ [ERROR] Worker "cimelia-inventory-staging" (env: staging) not found.\n\n  If this is a new Worker, run `wrangler deploy` first to create it.\n' >&2;;
            noenv) printf '✘ [ERROR] Worker "cimelia-inventory-staging" not found.\n' >&2;;
            code) echo "✘ [ERROR] A request to the Cloudflare API failed. This Worker does not exist on your account. [code: 10007]" >&2;;
            route) printf '✘ [ERROR] Route not found.\n' >&2;;
            found) printf '✘ [ERROR] Worker "cimelia-inventory-staging" found.\n' >&2;;
            nodot) printf '✘ [ERROR] Worker "cimelia-inventory-staging" (env: staging) not found\n' >&2;;
            x) printf '✘ [ERROR] Worker "x" not found.\n' >&2;;
            prodname) printf '✘ [ERROR] Worker "cimelia-inventory" (env: staging) not found.\n' >&2;;
            otherenv) printf '✘ [ERROR] Worker "cimelia-inventory-staging" (env: production) not found.\n' >&2;;
          esac; exit 1; fi
        names="${T10_SECRETS-}"; [ -e "$T10_SINK/put-done" ] && names="$names,BETTER_AUTH_SECRET"
        out="["; sep=""; IFS=, read -ra arr <<< "$names"; for s in "${arr[@]}"; do [ -n "$s" ] && out="$out$sep{\"name\":\"$s\",\"type\":\"secret_text\"}" && sep=,; done
        echo "$out]";;
      " secret put "*) loud "$@"; [ "${T10_PUT:-ok}" = ok ] || { echo "✘ [ERROR] Authentication error [code: 10000]" >&2; exit 1; }
        touch "$T10_SINK/put-done"; echo "✨ Success! Uploaded secret $3";;
      " deployments list "*) loud "$@"; v="T10_DEPLOY_$e"; case "${!v:-auth}" in
          ok) echo "Created: 2026-12-01T00:00:00Z"; echo "Version(s): (100%) 00000000-0000-4000-8000-000000000000";;
          notfound) echo "✘ [ERROR] A request to the Cloudflare API failed. [code: 10007]" >&2; exit 1;;
          # The 4.170.0 text with this env's own Worker name (A1.2 table) / with a name that is not this env's.
          nf-own) case "$e" in staging) w=cimelia-inventory-staging;; *) w=cimelia-inventory;; esac
            printf '✘ [ERROR] Worker "%s" (env: %s) not found.\n' "$w" "$e" >&2; exit 1;;
          nf-x) printf '✘ [ERROR] Worker "x" not found.\n' >&2; exit 1;;
          nf-swapped) case "$e" in staging) w=cimelia-inventory;; *) w=cimelia-inventory-staging;; esac
            printf '✘ [ERROR] Worker "%s" (env: %s) not found.\n' "$w" "$e" >&2; exit 1;;
          # P30-live (RESULTS-T6.md, 2026-12-04): a token scoped to the other env's Worker gets HTTP 403 and wrangler
          # 4.170.0 prints the two lines below, with no [code: N]. Piped (not a TTY) it still colours the [ERROR]
          # line (seen in the probe's captured output), so f403-ansi is the form secret-pipe.sh really reads.
          # Near misses (must stay "other"): f403-otherw the other env's Worker in the path; f403-acct another
          # account id; f403-nodot the second line without its dot; f403-only1 / f403-only2 one of the two lines;
          # f403-settings the same refusal for /settings, not /deployments; f403-429 / f403-5xx the request line with a
          # rate-limit or server-error line in place of "No access...".
          f403*) case "$e" in staging) w=cimelia-inventory-staging; ow=cimelia-inventory;; *) w=cimelia-inventory; ow=cimelia-inventory-staging;; esac
            acc="$T10_ACCOUNT"; tail=deployments; l2='No access to the specified resource.'; one=1; two=1
            case "${!v}" in
              f403-otherw) w="$ow";; f403-acct) acc=00000000000000000000000000000000;; f403-nodot) l2='No access to the specified resource';;
              f403-only1) two=0;; f403-only2) one=0;; f403-settings) tail=settings;;
              # Not a refusal: the same request line followed by a rate limit or a server error (plan rev 7.6, A8).
              f403-429) l2='Rate limited. Please wait and consider throttling your request speed [code: 10429]';;
              f403-5xx) l2='Internal Server Error (HTTP 502) [code: 10013]';; esac
            l1="A request to the Cloudflare API (/accounts/$acc/workers/scripts/$w/$tail) failed."
            if [ "${!v}" = f403-ansi ]; then
              [ "$one" = 1 ] && printf '\033[31m✘ \033[41;31m[\033[41;97mERROR\033[41;31m]\033[0m \033[1m%s\033[0m\n\n' "$l1" >&2
            else [ "$one" = 1 ] && printf '✘ [ERROR] %s\n\n' "$l1" >&2; fi
            [ "$two" = 1 ] && printf '  %s\n\n' "$l2" >&2
            exit 1;;
          *) echo "✘ [ERROR] A request to the Cloudflare API failed. Authentication error [code: 10000]" >&2; exit 1;; esac;;
      *) loud "$@"; exit 1;;
    esac;;
  *) loud "$@"; exit 1;;   # path-wrangler, pnpm, anything else: must never run
esac
STUB
  } > "$WORK/stub"
  chmod +x "$WORK/stub"
  mkdir -p "$WORK/bin"
  for t in gh openssl pbpaste pbcopy wrangler pnpm npx env; do ln -sf "$WORK/stub" "$WORK/bin/$t"; done
  # Review loop 3, finding 2 and SHELLOPTS=allexport: the script's own grep (token shape), awk (classify) and tr run
  # with its environment, not scrubbed. A quiet pass-through records their argv and env (never stdin: the token is
  # their input by design) as "<n>-pass-<tool>", then execs the real tool, so `T` or a hook in their env is seen.
  { printf '#!/bin/bash\nT10_SINK=%q\n' "$WORK/case/sink"; cat <<'PASS'
me="pass-${0##*/}"
until mkdir "$T10_SINK/seq.lock" 2>/dev/null; do :; done
seqf="$T10_SINK/seq"; n=$(( $(/bin/cat "$seqf" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$seqf"; rmdir "$T10_SINK/seq.lock"
d="$T10_SINK/calls/$(printf %03d "$n")-$me"; mkdir -p "$d"
printf '%s\n' "$@" > "$d/argv"; /usr/bin/env > "$d/env"; pwd > "$d/cwd"
exec "/usr/bin/${0##*/}" "$@"
PASS
  } > "$WORK/pass"
  chmod +x "$WORK/pass"
  for t in grep awk tr; do ln -sf "$WORK/pass" "$WORK/bin/$t"; done
}

# ------------------------------------------------------------------ one run
# run <label> <bash-flags or -> <args...>; the case's T10_* settings come from the caller's environment.
run(){
  LABEL="$1"; local flags="$2"; shift 2
  ROOT="$WORK/case/root"; SINK="$WORK/case/sink"; rm -rf "$WORK/case"
  mkdir -p "$ROOT/e2e/staging/setup" "$ROOT/node_modules/.bin" "$ROOT/.github/scripts" "$SINK/calls" "$WORK/case/home" "$WORK/case/tmp"
  cp "$SCRIPT" "$ROOT/e2e/staging/setup/secret-pipe.sh"
  cp "$STUDIO/wrangler.jsonc" "$STUDIO/package.json" "$ROOT/"
  ln -s "$WORK/stub" "$ROOT/node_modules/.bin/wrangler"
  # T10_EXTRA_FILE: a file the case adds to the root (security re-check N2: a second wrangler config).
  [ -n "${T10_EXTRA_FILE:-}" ] && printf '{ "name": "t10-other-config" }\n' > "$ROOT/$T10_EXTRA_FILE"
  # T10_PARENT_FILE: a config the case puts in the root's PARENT folder (security re-check, fix 1: without --config,
  # wrangler finds a parent wrangler.json before the cwd's wrangler.jsonc).
  [ -n "${T10_PARENT_FILE:-}" ] && printf '{ "name": "t10-parent-config", "env": { "staging": {}, "production": {} } }\n' > "$WORK/case/$T10_PARENT_FILE"
  # The values live only in sink files the stubs read, never in the script's env, so any canary in a child's
  # env, argv or the output came through the script.
  printf '%s' "$CANARY_SECRET" > "$SINK/openssl-rand"
  printf '%s' "${T10_CLIPBOARD-$CANARY_TOKEN}" > "$SINK/clipboard"
  printf '%s' "$CANARY_SWAP" > "$SINK/clipboard2"
  # Stub settings (read by the stub, not passed through the script's environment; see write_stub).
  { local k; for k in T10_ACCOUNT=${T10_ACCOUNT:-$ACCOUNT_ID} T10_GH_LOGIN=${T10_GH_LOGIN:-$GH_LOGIN} T10_REPO=$REPO \
      T10_GH_ENVS=${T10_GH_ENVS:-staging,production} T10_WORKER_MISSING=${T10_WORKER_MISSING:-} T10_SECRETS=${T10_SECRETS-} \
      T10_PUT=${T10_PUT:-ok} T10_GH_SET=${T10_GH_SET:-ok} T10_GH_STALE=${T10_GH_STALE:-} T10_CLIP_SWITCH_AFTER=${T10_CLIP_SWITCH_AFTER:-} \
      T10_DEPLOY_staging=${T10_DEPLOY_staging:-} T10_DEPLOY_production=${T10_DEPLOY_production:-}; do
      printf '%s=%q\n' "${k%%=*}" "${k#*=}"; done; } > "$SINK/config"
  cat > "$ROOT/.github/scripts/wrangler-config-check.mjs" <<'JS'
import fs from "node:fs";
const d = `${process.env.T10_SINK}/calls/source-check-${Date.now()}-${process.pid}`; fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(`${d}/argv`, process.argv.slice(2).join("\n") + "\n");
console.log("STUB source-check argv:", process.argv.slice(2).join(" "), "env:", JSON.stringify(process.env));
process.exit(process.env.T10_SOURCE_CHECK === "fail" ? 1 : 0);
JS
  # Review loop 3, finding 1: "-" runs the script DIRECTLY (as the runbook does), so its `#!/bin/bash -p` shebang
  # applies. Any other value is the interpreter words to run it with (`bash`, `bash -x`, `/bin/bash -p -x`).
  # EXTRA_ENV is one word (word-split); EXTRA_ENVS is an array for values with spaces (exported function bodies).
  # T10_NO_PATH=1 runs the script with no PATH entry in its environment at all (plan rev 7.6, A8 start guard).
  local -a sh=(); [ "$flags" != - ] && read -ra sh <<< "$flags"
  local -a pathenv=("PATH=$WORK/bin:/usr/bin:/bin:/usr/sbin:/sbin:$NODE_DIR"); [ -n "${T10_NO_PATH:-}" ] && pathenv=()
  ( cd "$ROOT" && env -i HOME="$WORK/case/home" TMPDIR="$WORK/case/tmp" ${pathenv[@]+"${pathenv[@]}"} \
      LANG=C USER=t10user LOGNAME=t10user T10_SINK="$SINK" T10_SOURCE_CHECK="${T10_SOURCE_CHECK:-}" \
      ${EXTRA_ENV:+$EXTRA_ENV} ${EXTRA_ENVS[@]+"${EXTRA_ENVS[@]}"} ${sh[@]+"${sh[@]}"} ./e2e/staging/setup/secret-pipe.sh "$@" < /dev/null > "$WORK/case/out" 2>&1 )
  CODE=$?
  OUT="$WORK/case/out"
}

# ------------------------------------------------------------------ assertions on the last run
VOCAB='^(ok (start|source-check|whoami|login|env-exists|pre-secret|put|readback|shape|own-(staging|production)|cross-(staging|production)|gh-set|gh-readback|clipboard-cleared)|fail (start|source-check|whoami|login|env-exists|pre-secret|put|readback|shape|own-(staging|production)|cross-(staging|production)|gh-set|gh-readback|clipboard-cleared) (exists|missing|shape|auth-refused|not-found|other|exit-[0-9]+))$'
vocab_only(){ ! grep -Evq "$VOCAB" "$OUT"; }
slices(){ local c="$1"; printf '%s\n' "$c" "${c:0:12}" "${c:12:12}" "${c: -12}"; }
canary_free_output(){ local c; for c in $(slices "$CANARY_SECRET") $(slices "$CANARY_TOKEN"); do grep -Fq -- "$c" "$OUT" && return 1; done; return 0; }
canary_free_files(){ local c; for c in "$CANARY_SECRET" "$CANARY_TOKEN" "${CANARY_SECRET:3:16}" "${CANARY_TOKEN:3:16}"; do
  grep -rFlq -- "$c" "$ROOT" "$WORK/case/home" "$WORK/case/tmp" 2>/dev/null && return 1; done; return 0; }
calls(){ ls "$SINK/calls" 2>/dev/null | sort; }
calls_of(){ calls | grep -E -- "^[0-9]+-$1\$"; }
no_calls_of(){ local t; for t in "$@"; do [ -z "$(calls_of "$t")" ] || return 1; done; }
argv_has(){ grep -Fqx -- "$2" "$SINK/calls/$1/argv"; }
log_paths_gone(){ local c p; for c in $(calls_of wrangler); do p="$(grep '^WRANGLER_LOG_PATH=' "$SINK/calls/$c/env" | cut -d= -f2-)"
  [ -n "$p" ] || return 1; [ ! -e "$p" ] || return 1; done; }
wrangler_calls_clean(){ local c; for c in $(calls_of wrangler); do ! grep -q '^CLOUDFLARE_ENV=' "$SINK/calls/$c/env" || return 1
  argv_has "$c" --env || return 1; [ "$(cat "$SINK/calls/$c/cwd")" = "$ROOT" ] || return 1; done; }
# Security review B1: wrangler loads .env, .env.local, .env.<env>, .env.<env>.local from the cwd unless --env-file is
# given (wrangler 4.170.0). An argv file passes when it holds exactly one --env-file / --envFile (yargs camel-case
# alias), with the value /dev/null (`--env-file /dev/null` or `--env-file=/dev/null`).
envfile_devnull_argv(){ awk '
  want { if ($0 != "/dev/null") bad = 1; want = 0; next }
  $0 == "--env-file" || $0 == "--envFile" { n++; want = 1; next }
  /^--(env-file|envFile)=/ { n++; v = $0; sub(/^[^=]*=/, "", v); if (v != "/dev/null") bad = 1 }
  END { exit (n == 1 && !bad && !want) ? 0 : 1 }' "$1"; }
wrangler_calls_envfile(){ local c n=0; for c in $(calls_of wrangler); do n=$((n + 1)); envfile_devnull_argv "$SINK/calls/$c/argv" || return 1; done; [ "$n" -gt 0 ]; }
envfile_selftest(){
  local f="$WORK/argv-case" s
  for s in $'secret\nlist\n--env\nstaging\n--env-file\n/dev/null' $'deployments\nlist\n--env-file=/dev/null\n--env\nproduction'; do
    printf '%s\n' "$s" > "$f"; check "env-file check passes: $(tr '\n' ' ' <<< "$s")" "refused" envfile_devnull_argv "$f"; done
  for s in $'secret\nlist\n--env\nstaging' $'whoami\n--env-file\n/dev/nullx' $'whoami\n--env-files\n/dev/null' \
      $'whoami\n--env-file\n/dev/null\n--env-file\nstaging.vars' $'whoami\n--env-file\n/dev/null\n--envFile\nstaging.vars' \
      $'whoami\n--env-file=staging.vars' $'whoami\n--env-file'; do
    printf '%s\n' "$s" > "$f"; check "env-file check near miss refused: $(tr '\n' ' ' <<< "$s")" "passed" not envfile_devnull_argv "$f"; done
}
# Security re-check fix 1: every wrangler argv holds exactly one config flag (`--config`, `--config=`, `-c`), whose
# value is exactly `wrangler.jsonc`, and it comes before `--env-file`.
config_jsonc_argv(){ awk '
  want { if ($0 != "wrangler.jsonc") bad = 1; want = 0; next }
  $0 == "--config" || $0 == "-c" { n++; want = 1; if (ef) bad = 1; next }
  /^--config=/ { n++; v = $0; sub(/^[^=]*=/, "", v); if (v != "wrangler.jsonc") bad = 1; if (ef) bad = 1; next }
  $0 == "--env-file" || /^--env-file=/ || $0 == "--envFile" { ef = 1 }
  END { exit (n == 1 && !bad && !want) ? 0 : 1 }' "$1"; }
wrangler_calls_config(){ local c n=0; for c in $(calls_of wrangler); do n=$((n + 1)); config_jsonc_argv "$SINK/calls/$c/argv" || return 1; done; [ "$n" -gt 0 ]; }
# What the stub's model of wrangler's lookup resolved (see the stub): the root's wrangler.jsonc for every call.
wrangler_calls_resolve_root_jsonc(){ local c n=0; for c in $(calls_of wrangler); do n=$((n + 1))
  [ "$(cat "$SINK/calls/$c/config")" = "$ROOT/wrangler.jsonc" ] || return 1; done; [ "$n" -gt 0 ]; }
config_selftest(){
  local f="$WORK/argv-case" s
  for s in $'secret\nlist\n--env\nstaging\n--config\nwrangler.jsonc\n--env-file\n/dev/null' \
      $'deployments\nlist\n--env\nproduction\n--config=wrangler.jsonc\n--env-file\n/dev/null' $'whoami\n-c\nwrangler.jsonc\n--env-file\n/dev/null'; do
    printf '%s\n' "$s" > "$f"; check "config check passes: $(tr '\n' ' ' <<< "$s")" "refused" config_jsonc_argv "$f"; done
  for s in $'secret\nlist\n--env\nstaging\n--env-file\n/dev/null' $'whoami\n--config\nwrangler.json\n--env-file\n/dev/null' \
      $'whoami\n--config\n../wrangler.jsonc\n--env-file\n/dev/null' $'whoami\n--config\nwrangler.jsoncx' $'whoami\n--config=wrangler.toml' \
      $'whoami\n--config\nwrangler.jsonc\n--config\nwrangler.jsonc' $'whoami\n--env-file\n/dev/null\n--config\nwrangler.jsonc' \
      $'whoami\n--configs\nwrangler.jsonc' $'whoami\n--config'; do
    printf '%s\n' "$s" > "$f"; check "config check near miss refused: $(tr '\n' ' ' <<< "$s")" "passed" not config_jsonc_argv "$f"; done
}
not(){ ! "$@"; }
no_gh_set(){ [ -z "$(for k in $(calls_of gh); do argv_has "$k" set && echo y; done)" ]; }
has_line(){ grep -Eqx -- "$1" "$OUT"; }
steps_are(){ local want; want="$(printf '%s\n' "$@")"; [ "$(uniq "$OUT")" = "$want" ]; }
# Where the canary went: prints "<call> <stdin|argv|env:<VAR>>" per hit.
canary_hits(){ local c="$1" k; for k in $(calls); do
  [ -f "$SINK/calls/$k/stdin" ] && grep -Fq -- "$c" "$SINK/calls/$k/stdin" && echo "$k stdin"
  grep -Fq -- "$c" "$SINK/calls/$k/argv" && echo "$k argv"
  [ -f "$SINK/calls/$k/env" ] && grep -F -- "$c" "$SINK/calls/$k/env" | grep -v '^T10_' | cut -d= -f1 | sed "s/^/$k env:/"; done; }
clipboard_cleared_last(){ local last_paste last_clear; last_paste="$(calls_of pbpaste | tail -1)"; last_clear="$(ls "$SINK" | grep '^clipboard-cleared-' | sed 's/.*-//' | sort -n | tail -1)"
  [ -n "$last_clear" ] && { [ -z "$last_paste" ] || [ "$last_clear" -gt "${last_paste%%-*}" ]; }; }

# Review loop 1, finding 3b: every gh and wrangler child runs under `env -i` with an allow-list. Keys a child may hold:
# the allow-list (PATH HOME USER LOGNAME TMPDIR LANG TERM), what bash itself exports into the stub (PWD SHLVL _
# OLDPWD), and for wrangler the script's own CLOUDFLARE_ACCOUNT_ID, WRANGLER_LOG_PATH, WRANGLER_SEND_METRICS, plus
# CLOUDFLARE_API_TOKEN on `deployments list` only. Prints "<call> <key>" per key outside that set.
env_keys(){ grep -oE '^[A-Za-z_][A-Za-z0-9_]*=' "$SINK/calls/$1/env" | tr -d '='; }
child_env_extra(){ local c k allow; for c in $(calls_of gh) $(calls_of wrangler); do
  allow=" PATH HOME USER LOGNAME TMPDIR LANG TERM PWD SHLVL _ OLDPWD "
  case "$c" in *-wrangler) allow="$allow CLOUDFLARE_ACCOUNT_ID WRANGLER_LOG_PATH WRANGLER_SEND_METRICS "
    argv_has "$c" deployments && allow="$allow CLOUDFLARE_API_TOKEN ";; esac
  for k in $(env_keys "$c"); do case "$allow" in *" $k "*) ;; *) echo "$c $k";; esac; done; done; }
env_val(){ grep -E "^$2=" "$SINK/calls/$1/env" | head -1 | cut -d= -f2-; }
wrangler_env_pinned(){ local c n=0; for c in $(calls_of wrangler); do n=$((n + 1))
  [ "$(env_val "$c" CLOUDFLARE_ACCOUNT_ID)" = "$ACCOUNT_ID" ] || return 1; done; [ "$n" -gt 0 ]; }
wrangler_env_no_metrics(){ local c n=0; for c in $(calls_of wrangler); do n=$((n + 1))
  [ "$(env_val "$c" WRANGLER_SEND_METRICS)" = false ] || return 1; done; [ "$n" -gt 0 ]; }

common(){ # checks every case gets
  check "$LABEL: neither canary is on any child's argv (every stub, env(1) included; Q21)" \
    "$( { canary_hits "$CANARY_TOKEN"; canary_hits "$CANARY_SECRET"; canary_hits "$CANARY_SWAP"; } | grep ' argv$' | tr '\n' ';')" \
    test -z "$( { canary_hits "$CANARY_TOKEN"; canary_hits "$CANARY_SECRET"; canary_hits "$CANARY_SWAP"; } | grep ' argv$')"
  check "$LABEL: gh and wrangler children get only the allow-list plus the script's own variables (finding 3b)" \
    "$(child_env_extra | head -6 | tr '\n' ';')" test -z "$(child_env_extra)"
  check "$LABEL: no child (stubs, grep/awk/tr) holds T, BASH_ENV, ENV, SHELLOPTS, BASHOPTS or a BASH_FUNC_ entry (review loop 3)" \
    "$(child_env_hooks | head -6 | tr '\n' ';')" test -z "$(child_env_hooks)"
  check "$LABEL: no hook ran (BASH_ENV file, exported function; review loop 3)" "$(hook_files | tr '\n' ' ')" test -z "$(hook_files)"
  check "$LABEL: every line is in the A8 vocabulary" "$(grep -Ev "$VOCAB" "$OUT" | head -3 | cut -c1-120 | tr '\n' '|')" vocab_only
  check "$LABEL: no canary (or a 12-char slice) in stdout/stderr" "canary printed" canary_free_output
  check "$LABEL: no canary in any file left in the root, HOME or TMPDIR" "canary left in a file" canary_free_files
  check "$LABEL: every WRANGLER_LOG_PATH a wrangler call saw is set and gone at exit" "log dir unset or left behind" log_paths_gone
  check "$LABEL: wrangler only via ./node_modules/.bin, without CLOUDFLARE_ENV, with --env, from the root" "see sink" wrangler_calls_clean
  check "$LABEL: no PATH wrangler, pnpm or npx" "$(calls | grep -E 'path-wrangler|pnpm|npx' | tr '\n' ' ')" no_calls_of path-wrangler pnpm npx
  if [ -n "$(calls_of wrangler)" ]; then
    check "$LABEL: every wrangler call (wr and token_deployments) passes exactly one --env-file /dev/null (B1)" \
      "$(for k in $(calls_of wrangler); do envfile_devnull_argv "$SINK/calls/$k/argv" || printf '%s: %s; ' "$k" "$(tr '\n' ' ' < "$SINK/calls/$k/argv")"; done)" wrangler_calls_envfile
    check "$LABEL: every wrangler call passes exactly one --config wrangler.jsonc, before --env-file (re-check fix 1)" \
      "$(for k in $(calls_of wrangler); do config_jsonc_argv "$SINK/calls/$k/argv" || printf '%s: %s; ' "$k" "$(tr '\n' ' ' < "$SINK/calls/$k/argv")"; done)" wrangler_calls_config
    check "$LABEL: every wrangler call reads the root's wrangler.jsonc (stub models wrangler 4.170.0's lookup, P48c)" \
      "$(for k in $(calls_of wrangler); do printf '%s: %s; ' "$k" "$(cat "$SINK/calls/$k/config")"; done)" wrangler_calls_resolve_root_jsonc
    check "$LABEL: every wrangler call has CLOUDFLARE_ACCOUNT_ID=$ACCOUNT_ID (finding 4)" \
      "$(for k in $(calls_of wrangler); do printf '%s: %s; ' "$k" "$(env_val "$k" CLOUDFLARE_ACCOUNT_ID)"; done)" wrangler_env_pinned
    check "$LABEL: every wrangler call has WRANGLER_SEND_METRICS=false (finding 5)" \
      "$(for k in $(calls_of wrangler); do printf '%s: %s; ' "$k" "$(env_val "$k" WRANGLER_SEND_METRICS)"; done)" wrangler_env_no_metrics
  fi
}
expect_ok(){ check "$LABEL: exit 0" "exit $CODE" test "$CODE" -eq 0; }
expect_fail(){ check "$LABEL: non-zero exit" "exit $CODE" test "$CODE" -ne 0; check "$LABEL: prints $1" "$(tr '\n' '|' < "$OUT" | cut -c1-200)" has_line "$1"; }

# ------------------------------------------------------------------ cases
reset_case(){ unset T10_ACCOUNT T10_GH_LOGIN T10_GH_ENVS T10_CLIPBOARD T10_SOURCE_CHECK T10_WORKER_MISSING T10_SECRETS T10_PUT T10_GH_SET \
  T10_GH_STALE T10_DEPLOY_staging T10_DEPLOY_production T10_EXTRA_FILE T10_PARENT_FILE T10_CLIP_SWITCH_AFTER T10_NO_PATH EXTRA_ENV EXTRA_ENVS; }

auth_happy(){ # $1 label
  run "$1" - auth-secret staging; common; expect_ok
  check "$LABEL: steps start, source-check, whoami, pre-secret, put, readback" "$(tr '\n' '|' < "$OUT")" \
    steps_are "ok start" "ok source-check" "ok whoami" "ok pre-secret" "ok put" "ok readback"
  local hits; hits="$(canary_hits "$CANARY_SECRET")"
  check "$LABEL: the secret reaches the sink once, on the stdin of wrangler secret put BETTER_AUTH_SECRET --env staging" "hits: $(tr '\n' ';' <<< "$hits")" \
    test "$(wc -l <<< "$hits" | tr -d ' ')" = 1 -a -n "$(grep -E -- '-wrangler stdin$' <<< "$hits")"
  local put; put="$(grep -E -- '-wrangler stdin$' <<< "$hits" | cut -d' ' -f1)"
  check "$LABEL: that call is secret put BETTER_AUTH_SECRET --env staging --config wrangler.jsonc --env-file /dev/null" "argv: $(tr '\n' ' ' < "$SINK/calls/${put:-none}/argv" 2>/dev/null)" \
    test "$(tr '\n' ' ' < "$SINK/calls/${put:-none}/argv" 2>/dev/null)" = "secret put BETTER_AUTH_SECRET --env staging --config wrangler.jsonc --env-file /dev/null "
  check "$LABEL: the source check ran as 'source staging'" "not seen" test -n "$(grep -lx staging "$SINK"/calls/source-check-*/argv 2>/dev/null)"
}

token_happy(){ # $1 label, $2 env
  local e="$2" other; [ "$e" = staging ] && other=production || other=staging
  run "$1" - cf-token "$e"; common; expect_ok
  check "$LABEL: steps start, source-check, login, env-exists, shape, own-$e, cross-$other, gh-set, gh-readback, clipboard-cleared" "$(tr '\n' '|' < "$OUT")" \
    steps_are "ok start" "ok source-check" "ok login" "ok env-exists" "ok shape" "ok own-$e" "ok cross-$other" "ok gh-set" "ok gh-readback" "ok clipboard-cleared"
  # env(1) execs into the command it starts with the same environ, so its env hits are that command's (its argv counts).
  local hits stdin_hits env_hits bad; hits="$(canary_hits "$CANARY_TOKEN" | grep -v -- '-env env:')"
  stdin_hits="$(grep ' stdin$' <<< "$hits")"; env_hits="$(grep ' env:' <<< "$hits")"
  bad="$(grep -Ev ' stdin$| env:CLOUDFLARE_API_TOKEN$' <<< "$hits" | grep -v '^$')"
  check "$LABEL: the token reaches the sink on stdin once (gh secret set CLOUDFLARE_API_TOKEN --env $e --repo $REPO)" "stdin hits: $(tr '\n' ';' <<< "$stdin_hits")" \
    test "$(grep -c . <<< "$stdin_hits")" = 1 -a "$(tr '\n' ' ' < "$SINK/calls/$(cut -d' ' -f1 <<< "$stdin_hits")/argv" 2>/dev/null)" = "secret set CLOUDFLARE_API_TOKEN --env $e --repo $REPO "
  check "$LABEL: otherwise only as CLOUDFLARE_API_TOKEN of the two wrangler deployments list calls (Y8b)" "other hits: $(tr '\n' ';' <<< "$bad") env hits: $(tr '\n' ';' <<< "$env_hits")" \
    test -z "$bad" -a "$(grep -c -- '-wrangler env:CLOUDFLARE_API_TOKEN$' <<< "$env_hits")" = 2 -a "$(grep -c . <<< "$env_hits")" = 2
  check "$LABEL: own is deployments list --env $e, cross is --env $other" "see sink" \
    test -n "$(for k in $(calls_of wrangler); do argv_has "$k" deployments && argv_has "$k" "$e" && echo y; done)" \
         -a -n "$(for k in $(calls_of wrangler); do argv_has "$k" deployments && argv_has "$k" "$other" && echo y; done)"
  check "$LABEL: the clipboard is cleared after the last paste" "no pbcopy </dev/null after the last pbpaste" clipboard_cleared_last
  check "$LABEL: pbpaste ran exactly once (finding 1)" "$(calls_of pbpaste | tr '\n' ' ')" test "$(calls_of pbpaste | grep -c .)" = 1
}

# Review loop 1, finding 1 (TOCTOU): the clipboard changes after the N-th read. With one read nothing changes: the
# value gh stored equals the value both wrangler checks saw, and it is the first read's value; the swapped value
# reaches no child.
token_values(){ # prints "own=<v> cross=<v> set=<v>" from the sink (values stay in this test process)
  local k own="" cross="" set=""
  for k in $(calls_of wrangler); do argv_has "$k" deployments || continue
    if argv_has "$k" "$1"; then own="$(env_val "$k" CLOUDFLARE_API_TOKEN)"; else cross="$(env_val "$k" CLOUDFLARE_API_TOKEN)"; fi; done
  for k in $(calls_of gh); do argv_has "$k" set && set="$(cat "$SINK/calls/$k/stdin")"; done
  printf 'own=%s cross=%s set=%s' "$own" "$cross" "$set"; }
toctou_case(){ # $1 = N
  reset_case; T10_DEPLOY_staging=ok; T10_DEPLOY_production=auth; T10_CLIP_SWITCH_AFTER="$1"
  run "cf-token staging, the clipboard changes after read $1 (TOCTOU)" - cf-token staging; common; expect_ok
  check "$LABEL: pbpaste ran exactly once" "$(calls_of pbpaste | tr '\n' ' ')" test "$(calls_of pbpaste | grep -c .)" = 1
  local v; v="$(token_values staging)"
  check "$LABEL: the value gh stored equals the value own and cross checked, and is the first read" "values differ (not shown)" \
    test "$v" = "own=$CANARY_TOKEN cross=$CANARY_TOKEN set=$CANARY_TOKEN"
  check "$LABEL: the swapped clipboard value reaches no child (stdin, argv, env) and no output" "$(canary_hits "$CANARY_SWAP" | tr '\n' ';')" \
    test -z "$(canary_hits "$CANARY_SWAP")" -a -z "$(grep -F -- "${CANARY_SWAP:3:16}" "$OUT")"
}

refused_at_start(){ # $1 label, $2 flags, then args
  local label="$1" flags="$2"; shift 2
  run "$label" "$flags" "$@"
  case "$flags" in *x*) check "$LABEL: no canary in stdout/stderr" "canary printed" canary_free_output;; *) common;; esac
  expect_fail "fail start [a-z0-9-]+"
  check "$LABEL: no tool ran (not even the source check)" "$(calls | tr '\n' ' ')" test -z "$(calls)"
  check "$LABEL: no hook ran (BASH_ENV file, exported function)" "$(hook_files | tr '\n' ' ')" test -z "$(hook_files)"
}

# Review loop 3, finding 1: a hook (BASH_ENV file, exported bash function) writes "$WORK/case/hook-<what>-<pid>"
# holding its environment or its arguments, so a hook that ran at all, in the script or in any child, leaves a file.
hook_files(){ ls "$WORK/case" 2>/dev/null | grep '^hook-'; }
write_hooks(){
  printf '/usr/bin/env > "%s/case/hook-bashenv-$$"\n' "$WORK" > "$WORK/hook.sh"
  # Valid function bodies (bash 3.2.57 imports `BASH_FUNC_<name>%%=() {...}`; the old `BASH_FUNC_t10f%%=x` is not one).
  FN_UNAME="BASH_FUNC_uname%%=() {  /usr/bin/env > \"$WORK/case/hook-uname-\$\$\"; command uname \"\$@\"; }"
  FN_PRINTF="BASH_FUNC_printf%%=() {  builtin printf '%s\\n' \"\$*\" >> \"$WORK/case/hook-printf-\$\$\"; builtin printf \"\$@\"; }"
}
# Keys no recorded child (stubs and the grep/awk/tr pass-throughs) may hold: T, the shell hooks, exported functions.
child_env_hooks(){ local k; for k in $(calls); do grep -E '^(T|BASH_ENV|ENV|SHELLOPTS|BASHOPTS)=|^BASH_FUNC_' "$SINK/calls/$k/env" 2>/dev/null \
  | cut -d= -f1 | sed "s/^/$k /"; done; }

main(){
  echo "# T10 secret-pipe.sh — $(date -u +%FT%TZ)"
  lint_selftest
  envfile_selftest
  config_selftest
  if [ ! -f "$SCRIPT" ]; then
    failc "secret-pipe.sh exists" "$SCRIPT is missing (plan step 6b, App. A8); the cases below need it"
    printf 'T10: %d passed, %d failed\n' "$PASSED" "$FAILED"; exit 1
  fi
  # Security re-check fix 4: the runbook (Y6, Y8) calls `e2e/staging/setup/secret-pipe.sh ...` directly, not via bash.
  check "secret-pipe.sh is executable (-x), so the runbook's direct call runs" "mode $(ls -l "$SCRIPT" | cut -c1-10)" test -x "$SCRIPT"
  # Review loop 3, finding 1 (a): the shebang names bash by absolute path (PATH does not choose it) with -p.
  check "secret-pipe.sh starts with '#!/bin/bash -p'" "line 1: $(head -1 "$SCRIPT")" test "$(head -1 "$SCRIPT")" = '#!/bin/bash -p'
  local lint; lint="$(lint_text "$SCRIPT")"
  check "lint: secret-pipe.sh text breaks no A8 lint rule" "$(tr '\n' ';' <<< "$lint")" test -z "$lint"
  write_stub
  write_hooks

  # Happy paths
  reset_case; T10_WORKER_MISSING=1; auth_happy "auth-secret staging, Worker not created yet"
  reset_case; T10_WORKER_MISSING=noenv; auth_happy "auth-secret staging, Worker missing, not-found text without (env: ...)"
  reset_case; T10_WORKER_MISSING=code; auth_happy "auth-secret staging, Worker missing, older [code: 10007] form"
  reset_case; T10_SECRETS=BETTER_AUTH_SECRET_OLD,OTHER; auth_happy "auth-secret staging, near miss: only BETTER_AUTH_SECRET_OLD exists"
  reset_case; T10_DEPLOY_staging=ok; T10_DEPLOY_production=auth; token_happy "cf-token staging" staging
  reset_case; T10_DEPLOY_production=ok; T10_DEPLOY_staging=auth; token_happy "cf-token production" production
  local tok
  for tok in "$CANARY_TOKEN"$'\r\n' "${CANARY_TOKEN:0:40}" "$CANARY_TOKEN"_xxxxxxxxxxxxxxxx; do  # trailing CRLF; 40 chars; 64 chars
    reset_case; T10_DEPLOY_staging=ok; T10_DEPLOY_production=auth; T10_CLIPBOARD="$tok"
    CANARY_TOKEN_SAVE="$CANARY_TOKEN"; CANARY_TOKEN="$(printf '%s' "$tok" | tr -d '\r\n')"
    token_happy "cf-token staging, near miss: clipboard of ${#CANARY_TOKEN} chars$([ "$tok" != "$CANARY_TOKEN" ] && echo ' + CRLF')" staging
    CANARY_TOKEN="$CANARY_TOKEN_SAVE"
  done

  # Refusals at start
  reset_case; refused_at_start "auth-secret under bash -x" "bash -x" auth-secret staging
  # Review loop 3, finding 1 (b): with -p kept and -x added, the trace refusal alone stops the run.
  reset_case; refused_at_start "auth-secret under /bin/bash -p -x" "/bin/bash -p -x" auth-secret staging
  reset_case; EXTRA_ENV=SHELLOPTS=xtrace; refused_at_start "auth-secret with SHELLOPTS=xtrace" - auth-secret staging
  reset_case; EXTRA_ENV=WRANGLER_LOG=debug; refused_at_start "auth-secret with WRANGLER_LOG=debug" - auth-secret staging
  reset_case; EXTRA_ENV=WRANGLER_LOG_SANITIZE=false; refused_at_start "auth-secret with WRANGLER_LOG_SANITIZE=false" - auth-secret staging
  reset_case; EXTRA_ENV=DEBUG=1; refused_at_start "auth-secret with DEBUG=1" - auth-secret staging
  reset_case; EXTRA_ENV=WRANGLER_LOG=debug; refused_at_start "cf-token staging with WRANGLER_LOG=debug" - cf-token staging
  local a
  for a in "" "auth-secret" "auth-secret production" "cf-token" "cf-token dev" "cf-token staging extra" "--help" "auth-secret staging extra"; do
    reset_case; # shellcheck disable=SC2086
    refused_at_start "invalid call '$a'" - $a
  done

  # Security re-check N2: a wrangler.json or wrangler.toml in the root would be read by wrangler next to (or instead
  # of) wrangler.jsonc, so the script stops with `fail start other` before any tool runs (zero wrangler calls).
  local cfg
  for cfg in wrangler.json wrangler.toml; do
    for a in "auth-secret staging" "cf-token staging"; do
      reset_case; T10_EXTRA_FILE="$cfg"; T10_DEPLOY_staging=ok; T10_DEPLOY_production=auth
      # shellcheck disable=SC2086
      refused_at_start "$a with a $cfg in the root" - $a
      check "$LABEL: prints exactly 'fail start other'" "$(tr '\n' '|' < "$OUT")" steps_are "fail start other"
      check "$LABEL: zero wrangler calls" "$(calls | tr '\n' ' ')" no_calls_of wrangler
    done
  done
  # Near miss: names that only look like a second config do not stop the script.
  for cfg in wrangler.json.bak wrangler.tomlx; do
    reset_case; T10_EXTRA_FILE="$cfg"; T10_WORKER_MISSING=1; auth_happy "auth-secret staging, near miss: a $cfg in the root"
  done

  # Security re-check fix 1: a wrangler.json (or .toml) in the root's PARENT folder must not change the target. The
  # N2 guard only looks in the cwd; the script passes --config wrangler.jsonc, so the run goes on and every call
  # reads the root's wrangler.jsonc (checked in common(): argv and the stub's model of wrangler's lookup).
  for cfg in wrangler.json wrangler.toml; do
    reset_case; T10_PARENT_FILE="$cfg"; T10_WORKER_MISSING=1; auth_happy "auth-secret staging, a $cfg in the parent folder"
    reset_case; T10_PARENT_FILE="$cfg"; T10_DEPLOY_staging=ok; T10_DEPLOY_production=auth; token_happy "cf-token staging, a $cfg in the parent folder" staging
  done
  reset_case; T10_PARENT_FILE=wrangler.json; T10_DEPLOY_production=ok; T10_DEPLOY_staging=auth; token_happy "cf-token production, a wrangler.json in the parent folder" production

  # Security re-check fix 3: variables that point wrangler elsewhere stop the script at start (set and not empty).
  local v
  for v in CLOUDFLARE_API_BASE_URL=http://127.0.0.1:9/client/v4 CLOUDFLARE_ACCOUNT_ID=00000000000000000000000000000000 WRANGLER_CACHE_DIR=/nonexistent-t10; do
    for a in "auth-secret staging" "cf-token staging"; do
      reset_case; EXTRA_ENV="$v"; T10_DEPLOY_staging=ok; T10_DEPLOY_production=auth
      # shellcheck disable=SC2086
      refused_at_start "$a with ${v%%=*} set" - $a
      check "$LABEL: prints exactly 'fail start other'" "$(tr '\n' '|' < "$OUT")" steps_are "fail start other"
    done
  done
  # Near miss: set but empty is not a redirect; the run goes on.
  for v in CLOUDFLARE_API_BASE_URL= CLOUDFLARE_ACCOUNT_ID= WRANGLER_CACHE_DIR=; do
    reset_case; EXTRA_ENV="$v"; T10_WORKER_MISSING=1; auth_happy "auth-secret staging, near miss: ${v%%=*} set but empty"
  done

  # Review loop 1, findings 2 and 3a: deprecated wrangler names, other credentials, gh host/token, proxies and Node
  # settings stop the script at start in both modes (set and not empty, as fix 3).
  for v in CF_API_BASE_URL=http://127.0.0.1:9/client/v4 CF_ACCOUNT_ID=00000000000000000000000000000000 CF_API_TOKEN=t10-outside \
      CF_API_KEY=t10-outside CF_EMAIL=t10@example.test CLOUDFLARE_API_KEY=t10-outside CLOUDFLARE_EMAIL=t10@example.test \
      CLOUDFLARE_API_TOKEN=t10-outside-token GH_HOST=gh.t10.example.test GH_ENTERPRISE_TOKEN=t10-outside \
      GITHUB_ENTERPRISE_TOKEN=t10-outside GH_TOKEN=t10-outside GITHUB_TOKEN=t10-outside \
      HTTP_PROXY=http://127.0.0.1:9 HTTPS_PROXY=http://127.0.0.1:9 ALL_PROXY=socks5://127.0.0.1:9 \
      http_proxy=http://127.0.0.1:9 https_proxy=http://127.0.0.1:9 all_proxy=socks5://127.0.0.1:9 \
      NODE_OPTIONS=--require=/nonexistent-t10.js NODE_EXTRA_CA_CERTS=/nonexistent-t10.pem NODE_TLS_REJECT_UNAUTHORIZED=0; do
    for a in "auth-secret staging" "cf-token staging"; do
      reset_case; EXTRA_ENV="$v"; T10_DEPLOY_staging=ok; T10_DEPLOY_production=auth
      # shellcheck disable=SC2086
      refused_at_start "$a with ${v%%=*} set" - $a
      check "$LABEL: prints exactly 'fail start other'" "$(tr '\n' '|' < "$OUT")" steps_are "fail start other"
    done
  done
  # Review loop 3, finding 1: a valid exported function (bash imports `BASH_FUNC_<name>%%=() {...}`; `compgen -e` does
  # not list it), a BASH_ENV/ENV hook file, SHELLOPTS=allexport, and a run through `bash` (which drops the shebang's
  # -p) all stop the script at start. No hook may run anywhere (script or child) and no canary may show up. The
  # exported uname reaches every stub (each runs `uname -a`, as wrangler's /bin/sh shim does); printf is the builtin
  # the token goes through.
  local -a hookenv
  for a in "auth-secret staging" "cf-token staging"; do
    for v in FN_UNAME FN_PRINTF BASH_ENV ENV SHELLOPTS T; do
      case "$v" in
        FN_UNAME) hookenv=("$FN_UNAME") ;; FN_PRINTF) hookenv=("$FN_PRINTF") ;;
        BASH_ENV) hookenv=("BASH_ENV=$WORK/hook.sh") ;; ENV) hookenv=("ENV=$WORK/hook.sh") ;;
        SHELLOPTS) hookenv=(SHELLOPTS=allexport) ;; T) hookenv=(T=t10-outside-T-value) ;;
      esac
      reset_case; EXTRA_ENVS=("${hookenv[@]}"); T10_DEPLOY_staging=ok; T10_DEPLOY_production=auth
      # shellcheck disable=SC2086
      refused_at_start "$a with ${hookenv[0]%%=*} exported (review loop 3)" - $a
      check "$LABEL: prints exactly 'fail start other'" "$(tr '\n' '|' < "$OUT")" steps_are "fail start other"
    done
    reset_case; T10_DEPLOY_staging=ok; T10_DEPLOY_production=auth
    # shellcheck disable=SC2086
    refused_at_start "$a run as 'bash secret-pipe.sh' (no -p; review loop 3)" bash $a
    check "$LABEL: prints exactly 'fail start other'" "$(tr '\n' '|' < "$OUT")" steps_are "fail start other"
  done
  # Near misses: -p kept through an explicit /bin/bash -p; names that only look like the refused ones; an exported
  # but EMPTY T, BASH_ENV, ENV (finding 3: only a non-empty value refuses) - the run goes on, and `unset T` at start
  # keeps the exported T away from every child (grep and awk included) after the token is read into it.
  reset_case; T10_WORKER_MISSING=1; run "auth-secret staging via /bin/bash -p (near miss: -p kept)" "/bin/bash -p" auth-secret staging; common; expect_ok
  check "$LABEL: steps start, source-check, whoami, pre-secret, put, readback" "$(tr '\n' '|' < "$OUT")" \
    steps_are "ok start" "ok source-check" "ok whoami" "ok pre-secret" "ok put" "ok readback"
  for v in T= BASH_ENV= ENV= TT=1 T10=1 BASH_FUNCX=1 SHELLOPTSX=1 ENVIRONMENT=t10; do
    reset_case; EXTRA_ENV="$v"; T10_DEPLOY_staging=ok; T10_DEPLOY_production=auth; token_happy "cf-token staging, near miss: $v exported" staging
    check "$LABEL: grep, awk and tr ran and were recorded (the pass-throughs see the script's env)" "$(calls | grep pass- | tr '\n' ' ')" \
      test -n "$(calls | grep -- '-pass-grep$')" -a -n "$(calls | grep -- '-pass-awk$')"
  done

  # Layer b needs every exported name to be one bash can unset (scrub): other names stop the script at start. Since
  # review loop 3 the start check reads the environment itself (/usr/bin/env -0), so these refuse for that reason;
  # `BASH_FUNC_t10f%%=x` is NOT a function body (bash imports none), and BASH_FUNC_t10f=1 is a valid identifier
  # refused only by the BASH_FUNC_ prefix rule.
  for v in FOO.PROXY_T10=1 'BASH_FUNC_t10f%%=x' BASH_FUNC_t10f=1 T10-DASH=1; do
    for a in "auth-secret staging" "cf-token staging"; do
      reset_case; EXTRA_ENV="$v"; T10_DEPLOY_staging=ok; T10_DEPLOY_production=auth
      # shellcheck disable=SC2086
      refused_at_start "$a with the exported name ${v%%=*} (not an identifier, or BASH_FUNC_)" - $a
      check "$LABEL: prints exactly 'fail start other'" "$(tr '\n' '|' < "$OUT")" steps_are "fail start other"
    done
  done
  # Plan rev 7.6 (A8) start guards: an exported BASHOPTS; no PATH in the environment (the env listing is then
  # treated as failed). Names that are not identifiers are the FOO.PROXY_T10 / T10-DASH cases above. refused_at_start
  # checks that no tool ran, pbpaste and pbcopy included, so the clipboard is untouched.
  for a in "auth-secret staging" "cf-token staging"; do
    reset_case; EXTRA_ENV=BASHOPTS=extglob; T10_DEPLOY_staging=ok; T10_DEPLOY_production=auth
    # shellcheck disable=SC2086
    refused_at_start "$a with BASHOPTS exported (rev 7.6)" - $a
    check "$LABEL: prints exactly 'fail start other'" "$(tr '\n' '|' < "$OUT")" steps_are "fail start other"
    reset_case; T10_NO_PATH=1; T10_DEPLOY_staging=ok; T10_DEPLOY_production=auth
    # shellcheck disable=SC2086
    refused_at_start "$a with no PATH in the environment (rev 7.6)" - $a
    check "$LABEL: prints exactly 'fail start other'" "$(tr '\n' '|' < "$OUT")" steps_are "fail start other"
  done
  # Near misses: set but empty is no redirect (fix 3 semantics); a variable that only looks like one of them
  # (FOO_PROXY_TEST, GH_HOSTNAME_T10) is not refused, and the allow-list keeps it away from every gh and wrangler child.
  for v in GH_HOST= HTTPS_PROXY= CLOUDFLARE_API_TOKEN= NODE_OPTIONS=; do
    reset_case; EXTRA_ENV="$v"; T10_WORKER_MISSING=1; auth_happy "auth-secret staging, near miss: ${v%%=*} set but empty"
  done
  for v in FOO_PROXY_TEST=http://127.0.0.1:9 GH_HOSTNAME_T10=gh.t10.example.test; do
    reset_case; EXTRA_ENV="$v"; T10_WORKER_MISSING=1; auth_happy "auth-secret staging, near miss: ${v%%=*} set (not on the deny-list)"
    check "$LABEL: ${v%%=*} reaches no gh or wrangler child" "$(child_env_extra | tr '\n' ';')" \
      test -z "$(for k in $(calls_of gh) $(calls_of wrangler); do env_keys "$k" | grep -x "${v%%=*}"; done)"
    reset_case; EXTRA_ENV="$v"; T10_DEPLOY_staging=ok; T10_DEPLOY_production=auth; token_happy "cf-token staging, near miss: ${v%%=*} set (not on the deny-list)" staging
    check "$LABEL: ${v%%=*} reaches no gh or wrangler child" "$(child_env_extra | tr '\n' ';')" \
      test -z "$(for k in $(calls_of gh) $(calls_of wrangler); do env_keys "$k" | grep -x "${v%%=*}"; done)"
  done
  # Finding 4: auth-secret mode pins the account too (the common check covers every wrangler call; this names it).
  reset_case; T10_WORKER_MISSING=1; run "auth-secret staging, account pinned" - auth-secret staging; common; expect_ok
  check "$LABEL: whoami, both secret list calls and secret put carry CLOUDFLARE_ACCOUNT_ID=$ACCOUNT_ID" "$(for k in $(calls_of wrangler); do printf '%s=%s; ' "$k" "$(env_val "$k" CLOUDFLARE_ACCOUNT_ID)"; done)" \
    test "$(for k in $(calls_of wrangler); do [ "$(env_val "$k" CLOUDFLARE_ACCOUNT_ID)" = "$ACCOUNT_ID" ] && echo y; done | grep -c y)" = 4
  # Finding 1: TOCTOU.
  local nread; for nread in 1 2 3; do toctou_case "$nread"; done

  # Security re-check fix 2: not-found needs this env's exact Worker name (A1.2 table, equal to wrangler.jsonc by the
  # source check). Near misses: another name, the other env's name, the right name with the wrong env.
  for nm in x prodname otherenv; do
    reset_case; T10_WORKER_MISSING="$nm"; run "auth-secret, near miss: secret list says a Worker '$nm' is not found" - auth-secret staging; common
    expect_fail "fail pre-secret other"; check "$LABEL: openssl never ran and nothing was put" "$(calls | tr '\n' ' ')" \
      test -z "$(calls_of openssl)" -a ! -e "$SINK/put-done"
  done
  reset_case; T10_DEPLOY_staging=ok; T10_DEPLOY_production=nf-own; run "cf-token staging, cross says production's own Worker is not found" - cf-token staging; common
  expect_fail "fail cross-production not-found"; check "$LABEL: no gh secret set" "set ran" no_gh_set
  reset_case; T10_DEPLOY_staging=ok; T10_DEPLOY_production=nf-x; run "cf-token staging, near miss: cross says Worker \"x\" not found" - cf-token staging; common
  expect_fail "fail cross-production other"; check "$LABEL: no gh secret set" "set ran" no_gh_set
  reset_case; T10_DEPLOY_staging=ok; T10_DEPLOY_production=nf-swapped; run "cf-token staging, near miss: cross names the staging Worker under env production" - cf-token staging; common
  expect_fail "fail cross-production other"; check "$LABEL: no gh secret set" "set ran" no_gh_set
  # P30-live: the real 403 refusal text (no [code: N]) counts as auth-refused only with both exact lines.
  reset_case; T10_DEPLOY_staging=ok; T10_DEPLOY_production=f403; token_happy "cf-token staging, cross gets the live 403 text (plain)" staging
  reset_case; T10_DEPLOY_staging=ok; T10_DEPLOY_production=f403-ansi; token_happy "cf-token staging, cross gets the live 403 text (ANSI, as piped)" staging
  reset_case; T10_DEPLOY_production=ok; T10_DEPLOY_staging=f403-ansi; token_happy "cf-token production, cross gets the live 403 text for the staging Worker (ANSI)" production
  local f4
  for f4 in f403-otherw f403-acct f403-nodot f403-only1 f403-only2 f403-settings; do
    reset_case; T10_DEPLOY_staging=ok; T10_DEPLOY_production="$f4"; run "cf-token staging, near miss: cross 403 text variant $f4" - cf-token staging; common
    expect_fail "fail cross-production other"; check "$LABEL: no gh secret set" "set ran" no_gh_set
  done
  # Plan rev 7.6 (A8): a rate limit or a server error after the request line is not a refusal: other, no gh set.
  for f4 in f403-429 f403-5xx; do
    reset_case; T10_DEPLOY_staging=ok; T10_DEPLOY_production="$f4"; run "cf-token staging, cross gets the request line then $f4" - cf-token staging; common
    expect_fail "fail cross-production other"; check "$LABEL: no gh secret set" "set ran" no_gh_set
    reset_case; T10_DEPLOY_production=ok; T10_DEPLOY_staging="$f4"; run "cf-token production, cross gets the request line then $f4" - cf-token production; common
    expect_fail "fail cross-staging other"; check "$LABEL: no gh secret set" "set ran" no_gh_set
  done
  reset_case; T10_DEPLOY_staging=f403-ansi; run "cf-token staging, own gets the 403 text: refused before cross" - cf-token staging; common
  expect_fail "fail own-staging auth-refused"; check "$LABEL: no gh secret set" "set ran" no_gh_set
  reset_case; T10_DEPLOY_staging=nf-own; run "cf-token staging, own says the staging Worker is not found" - cf-token staging; common
  expect_fail "fail own-staging not-found"; check "$LABEL: no gh secret set" "set ran" no_gh_set
  reset_case; T10_DEPLOY_production=nf-swapped; run "cf-token production, near miss: own names the staging Worker under env production" - cf-token production; common
  expect_fail "fail own-production other"; check "$LABEL: no gh secret set" "set ran" no_gh_set

  # Refusals later on
  reset_case; T10_SOURCE_CHECK=fail; run "auth-secret, source check fails" - auth-secret staging; common
  expect_fail "fail source-check [a-z0-9-]+"; check "$LABEL: no wrangler, openssl, gh or pbpaste ran" "$(calls | tr '\n' ' ')" no_calls_of wrangler openssl gh pbpaste
  reset_case; T10_SOURCE_CHECK=fail; run "cf-token, source check fails" - cf-token staging; common
  expect_fail "fail source-check [a-z0-9-]+"; check "$LABEL: no wrangler, gh secret set or pbpaste ran" "$(calls | tr '\n' ' ')" no_calls_of wrangler pbpaste

  reset_case; T10_SECRETS=BETTER_AUTH_SECRET; run "auth-secret, BETTER_AUTH_SECRET already exists" - auth-secret staging; common
  expect_fail "fail pre-secret exists"; check "$LABEL: openssl never ran and nothing was put" "$(calls | tr '\n' ' ')" \
    test -z "$(calls_of openssl)" -a ! -e "$SINK/put-done"
  # Near misses for the not-found rule: secret list fails with text that only looks like a missing Worker.
  local nm
  for nm in route found nodot; do
    reset_case; T10_WORKER_MISSING="$nm"; run "auth-secret, near miss: secret list fails with '$nm' text" - auth-secret staging; common
    expect_fail "fail pre-secret other"; check "$LABEL: openssl never ran and nothing was put" "$(calls | tr '\n' ' ')" \
      test -z "$(calls_of openssl)" -a ! -e "$SINK/put-done"
  done
  reset_case; T10_ACCOUNT=00000000000000000000000000000000; run "auth-secret, whoami shows another account" - auth-secret staging; common
  expect_fail "fail whoami [a-z0-9-]+"; check "$LABEL: nothing was put" "put ran" test ! -e "$SINK/put-done"
  reset_case; T10_WORKER_MISSING=1; T10_PUT=refused; run "auth-secret, secret put refused (stub echoes the value)" - auth-secret staging; common
  expect_fail "fail put auth-refused"

  local bad_shape i=0
  for bad_shape in "${CANARY_TOKEN:0:39}" "${CANARY_TOKEN}_xxxxxxxxxxxxxxxxx" "${CANARY_TOKEN:0:20}.${CANARY_TOKEN:21}" "${CANARY_TOKEN:0:20} ${CANARY_TOKEN:21}" "" \
      "$CANARY_TOKEN"$'\n'"$CANARY_TOKEN"; do
    i=$((i + 1)); reset_case; T10_DEPLOY_staging=ok; T10_CLIPBOARD="$bad_shape"
    run "cf-token, clipboard of the wrong shape #$i (39, 65 chars; a dot; a space; empty; two lines)" - cf-token staging; common
    expect_fail "fail shape shape"
    check "$LABEL: no wrangler call and no gh secret set" "$(calls | tr '\n' ' ')" test -z "$(calls_of wrangler)" -a -z "$(for k in $(calls_of gh); do argv_has "$k" set && echo y; done)"
    check "$LABEL: the clipboard is cleared at exit" "not cleared" clipboard_cleared_last
  done

  reset_case; T10_DEPLOY_staging=ok; T10_DEPLOY_production=notfound; run "cf-token staging, cross check says not-found" - cf-token staging; common
  expect_fail "fail cross-production not-found"; check "$LABEL: no gh secret set" "set ran" no_gh_set; check "$LABEL: clipboard cleared" "not cleared" clipboard_cleared_last
  reset_case; T10_DEPLOY_staging=ok; T10_DEPLOY_production=ok; run "cf-token staging, token also works on production" - cf-token staging; common
  expect_fail "fail cross-production [a-z0-9-]+"; check "$LABEL: no gh secret set" "set ran" no_gh_set
  reset_case; T10_DEPLOY_staging=auth; T10_DEPLOY_production=auth; run "cf-token staging, own check refused" - cf-token staging; common
  expect_fail "fail own-staging auth-refused"; check "$LABEL: no gh secret set" "set ran" no_gh_set
  reset_case; T10_GH_LOGIN=someone-else; run "cf-token staging, gh login is another user" - cf-token staging; common
  expect_fail "fail login [a-z0-9-]+"; check "$LABEL: pbpaste never ran" "$(calls | tr '\n' ' ')" no_calls_of pbpaste
  reset_case; T10_GH_ENVS=production; run "cf-token staging, environment missing" - cf-token staging; common
  expect_fail "fail env-exists [a-z0-9-]+"; check "$LABEL: pbpaste never ran" "$(calls | tr '\n' ' ')" no_calls_of pbpaste
  reset_case; T10_DEPLOY_staging=ok; T10_DEPLOY_production=auth; T10_GH_SET=refused; run "cf-token staging, gh secret set fails" - cf-token staging; common
  expect_fail "fail gh-set [a-z0-9-]+"; check "$LABEL: clipboard cleared" "not cleared" clipboard_cleared_last
  reset_case; T10_DEPLOY_staging=ok; T10_DEPLOY_production=auth; T10_GH_STALE=1; run "cf-token staging, readback shows an old updated_at" - cf-token staging; common
  expect_fail "fail gh-readback [a-z0-9-]+"

  printf 'T10: %d passed, %d failed\n' "$PASSED" "$FAILED"
  [ "$FAILED" -eq 0 ]
}
main

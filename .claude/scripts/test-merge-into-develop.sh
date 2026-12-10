#!/usr/bin/env bash
# Tests for merge-into-develop.sh with a fake `gh` first on PATH and a throwaway git "origin": no network, no GitHub
# login, no real PR.
# Run: .claude/scripts/test-merge-into-develop.sh   (exit 0 and "all ... passed" on success)
# Not covered here: the real `gh` output and GitHub's refusal wording.

set -u
set -o pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
ROOT="$(cd "$HERE/../.." && pwd -P)"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/merge-into-develop-test.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT

HEAD_SHA="3614172c0bdbab925f1f58155a7a5734c9dcead5"
REPO="design4pro/studio.cimelia.pl"

# A throwaway origin whose develop holds the real List L and the real matcher, and a clone that runs the script.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
ORIGIN="$WORK/origin"
CLONE="$WORK/clone"
commit_origin() { git -C "$ORIGIN" add -A && git -C "$ORIGIN" -c user.name=test -c user.email=test@example.invalid commit -qm "$1"; }
git init -q -b develop "$ORIGIN"
mkdir -p "$ORIGIN/.github/scripts"
cp "$ROOT/.github/list-l.txt" "$ORIGIN/.github/list-l.txt"
cp "$ROOT/.github/scripts/release-pr-body.mjs" "$ORIGIN/.github/scripts/release-pr-body.mjs"
commit_origin seed
git clone -q "$ORIGIN" "$CLONE"
mkdir -p "$CLONE/.claude/scripts"
cp "$HERE/merge-into-develop.sh" "$CLONE/.claude/scripts/merge-into-develop.sh"
SCRIPT="$CLONE/.claude/scripts/merge-into-develop.sh"

mkdir -p "$WORK/bin"
# The fake gh logs every call and answers from files in $FAKE_GH_DIR:
#   pr.<n>.json, checks.<n>.json (the n-th call, the last file repeats); files.1.json and files.2.json (the pages of
#   the files API, page 2 only with --paginate); auto.err / merge.err (that merge fails with this stderr);
#   disable.fail; watch.exit (exit code of `pr checks --watch`).
# `--admin`, and any other subcommand, is logged as FORBIDDEN and fails.
cat > "$WORK/bin/gh" << 'STUB'
#!/usr/bin/env bash
dir="$FAKE_GH_DIR"
printf '%s\n' "$*" >> "$dir/calls.log"
forbidden() { echo "FORBIDDEN: gh $*" >> "$dir/calls.log"; exit 99; }
serve() {
  local kind="$1" n=1 f
  [ -f "$dir/$kind.count" ] && n=$(( $(cat "$dir/$kind.count") + 1 ))
  echo "$n" > "$dir/$kind.count"
  f="$dir/$kind.$n.json"
  while [ ! -f "$f" ] && [ "$n" -gt 1 ]; do n=$((n - 1)); f="$dir/$kind.$n.json"; done
  [ -f "$f" ] || exit 1
  cat "$f"
}
case " $* " in *" --admin"* | *" --force"*) forbidden "$@" ;; esac
case "$1 ${2:-}" in
  "pr view") serve pr ;;
  "pr checks") case " $* " in *" --watch "*) exit "$(cat "$dir/watch.exit" 2> /dev/null || echo 0)" ;; *) serve checks ;; esac ;;
  "pr merge")
    case " $* " in
      *" --disable-auto "*) [ ! -f "$dir/disable.fail" ] ;;
      *" --auto "*) if [ -f "$dir/auto.err" ]; then cat "$dir/auto.err" >&2; exit 1; fi ;;
      *) if [ -f "$dir/merge.err" ]; then cat "$dir/merge.err" >&2; exit 1; fi ;;
    esac
    ;;
  "api "*)
    shift
    paginate=0 filter="" path=""
    while [ $# -gt 0 ]; do
      case "$1" in
        --paginate) paginate=1 ;;
        --jq) shift; filter="$1" ;;
        *) path="$1" ;;
      esac
      shift
    done
    [ "$path" = "repos/design4pro/studio.cimelia.pl/pulls/12/files?per_page=100" ] || forbidden api "$path"
    [ -f "$dir/files.1.json" ] || exit 1
    jq -r "$filter" "$dir/files.1.json" || exit 1
    if [ "$paginate" = 1 ] && [ -f "$dir/files.2.json" ]; then jq -r "$filter" "$dir/files.2.json"; fi
    ;;
  *) forbidden "$@" ;;
esac
STUB
chmod +x "$WORK/bin/gh"

PASS=0
FAIL=0
CASE=0
OUT=""
CODE=0

# pr_json <state> <base> <changed files> [autoMergeRequest json] [head]
pr_json() {
  echo "{\"state\":\"$1\",\"baseRefName\":\"$2\",\"changedFiles\":$3,\"autoMergeRequest\":${4:-null},\"headRefOid\":\"${5:-$HEAD_SHA}\"}"
}
# files <path...>: one page of the files API with these changed files.
files() { jq -n '[$ARGS.positional[] | {filename: ., status: "modified"}]' --args "$@"; }

# new_case <name>: fresh fixture dir with defaults (open PR into develop, one app file).
new_case() {
  CASE=$((CASE + 1))
  NAME="$1"
  export FAKE_GH_DIR="$WORK/case$CASE"
  mkdir -p "$FAKE_GH_DIR"
  : > "$FAKE_GH_DIR/calls.log"
  pr_json OPEN develop 1 > "$FAKE_GH_DIR/pr.1.json"
  files app/routes/home.tsx > "$FAKE_GH_DIR/files.1.json"
}

run_script() {
  OUT="$(PATH="$WORK/bin:$PATH" MERGE_POLL_SECONDS="${MERGE_POLL_SECONDS:-0}" MERGE_APPEAR_SECONDS="${MERGE_APPEAR_SECONDS:-30}" "$SCRIPT" "$@" 2> "$FAKE_GH_DIR/stderr.log")"
  CODE=$?
}

check() { # check <description> <condition-exit-status>
  if [ "$2" -eq 0 ]; then
    PASS=$((PASS + 1))
  else
    FAIL=$((FAIL + 1))
    echo "FAIL: $NAME: $1"
    echo "  exit=$CODE stdout=$OUT"
    sed 's/^/  stderr: /' "$FAKE_GH_DIR/stderr.log"
    sed 's/^/  gh: /' "$FAKE_GH_DIR/calls.log"
  fi
}
exits() { [ "$CODE" -eq "$1" ]; echo $?; }
has() { case "$OUT" in *"$1"*) echo 0 ;; *) echo 1 ;; esac; }
last_line() { [ "$(printf '%s\n' "$OUT" | tail -n 1)" = "$1" ]; echo $?; }
called() { grep -qxF -- "$1" "$FAKE_GH_DIR/calls.log"; echo $?; }
# no_merge: no `gh pr merge` that could merge, now or later (--disable-auto is the only one allowed).
no_merge() { ! grep '^pr merge ' "$FAKE_GH_DIR/calls.log" | grep -qv -- '--disable-auto'; echo $?; }
never_forbidden() { ! grep -q '^FORBIDDEN' "$FAKE_GH_DIR/calls.log"; echo $?; }

AUTO_CALL="pr merge 12 --repo $REPO --auto --merge --match-head-commit $HEAD_SHA"

new_case "clean PR: auto-merge is enabled on the head that was checked"
pr_json OPEN develop 1 > "$FAKE_GH_DIR/pr.2.json"
run_script 12
check "exit 0" $(exits 0)
check "auto-merge call pinned to the head" $(called "$AUTO_CALL")
check "result line" $(last_line "merge-into-develop: result=auto-merge pr=12 head=$HEAD_SHA")
check "no forbidden call" $(never_forbidden)

new_case "wrong base: a release PR into main is refused"
pr_json OPEN main 1 > "$FAKE_GH_DIR/pr.1.json"
run_script 12
check "exit 2" $(exits 2)
check "reason names the base" $(has "result=refused pr=12 head=$HEAD_SHA reason=base_is_main")
check "no merge call at all" $(! grep -q '^pr merge' "$FAKE_GH_DIR/calls.log"; echo $?)

new_case "near miss: a base that only starts with develop is refused"
pr_json OPEN develop-2 1 > "$FAKE_GH_DIR/pr.1.json"
run_script 12
check "exit 2" $(exits 2)
check "no merge" $(no_merge)

new_case "a PR that is not open is refused"
pr_json CLOSED develop 1 > "$FAKE_GH_DIR/pr.1.json"
run_script 12
check "exit 2" $(exits 2)
check "reason names the state" $(has "reason=state_is_CLOSED")
check "no merge" $(no_merge)

new_case "usage: missing, non-numeric and injected PR arguments"
run_script
check "no argument: exit 2" $(exits 2)
run_script "12a"
check "12a: exit 2" $(exits 2)
run_script '12 --admin'
check "injected: exit 2, clean line" $([ "$CODE" -eq 2 ] && [ "$OUT" = "merge-into-develop: result=refused pr=invalid head=unknown reason=usage" ]; echo $?)
check "no gh call at all" $([ ! -s "$FAKE_GH_DIR/calls.log" ]; echo $?)

new_case "List L: a migration is left to the user"
pr_json OPEN develop 2 > "$FAKE_GH_DIR/pr.1.json"
files app/routes/home.tsx migrations/0008_amused_doorman.sql > "$FAKE_GH_DIR/files.1.json"
run_script 12
check "exit 3" $(exits 3)
check "the path is printed" $(has "list-l: migrations/0008_amused_doorman.sql")
check "the app file is not" $([ "$(has 'home.tsx')" = 1 ]; echo $?)
check "result line" $(last_line "merge-into-develop: result=list-l pr=12 head=$HEAD_SHA")
check "no merge, no auto-merge" $(! grep -q '^pr merge' "$FAKE_GH_DIR/calls.log"; echo $?)

new_case "List L: auto-merge that is already on is turned off"
pr_json OPEN develop 1 '{"enabledAt":"2026-12-10T06:00:00Z"}' > "$FAKE_GH_DIR/pr.1.json"
files .github/workflows/ci.yml > "$FAKE_GH_DIR/files.1.json"
run_script 12
check "exit 3" $(exits 3)
check "auto-merge disabled" $(called "pr merge 12 --repo $REPO --disable-auto")
check "nothing merged" $(no_merge)

new_case "List L: auto-merge that cannot be turned off is an error"
pr_json OPEN develop 1 '{"enabledAt":"2026-12-10T06:00:00Z"}' > "$FAKE_GH_DIR/pr.1.json"
files package.json > "$FAKE_GH_DIR/files.1.json"
: > "$FAKE_GH_DIR/disable.fail"
run_script 12
check "exit 5" $(exits 5)
check "says auto-merge is still on" $(has "result=error pr=12 head=$HEAD_SHA reason=auto-merge_is_still_on")
check "the path is printed" $(has "list-l: package.json")

new_case "List L: the old path of a renamed file counts"
echo '[{"filename":"docs/old-ci.yml","previous_filename":".github/workflows/ci.yml","status":"renamed"}]' > "$FAKE_GH_DIR/files.1.json"
run_script 12
check "exit 3" $(exits 3)
check "the old path is printed" $(has "list-l: .github/workflows/ci.yml")
check "no merge" $(no_merge)

new_case "List L: a path on the second page of the file list counts"
pr_json OPEN develop 2 > "$FAKE_GH_DIR/pr.1.json"
files wrangler.jsonc > "$FAKE_GH_DIR/files.2.json"
run_script 12
check "exit 3" $(exits 3)
check "the path is printed" $(has "list-l: wrangler.jsonc")
check "no merge" $(no_merge)

new_case "near misses: paths that only look like List L get auto-merge"
pr_json OPEN develop 5 > "$FAKE_GH_DIR/pr.1.json"
files app/migrations.ts docs/migrations/0001.sql wrangler.jsonc.md app/package.json test/deploy/smoke.test.ts > "$FAKE_GH_DIR/files.1.json"
run_script 12
check "exit 0" $(exits 0)
check "auto-merge" $(called "$AUTO_CALL")

new_case "List L comes from origin/develop, not from the checked-out branch, and so does the matcher"
files migrations/0009_x.sql > "$FAKE_GH_DIR/files.1.json"
mkdir -p "$CLONE/.github/scripts"
cp "$CLONE/.github/list-l.txt" "$WORK/list-l.keep"
echo "nothing/**" > "$CLONE/.github/list-l.txt"
echo "export const parseListL = () => ['nothing']; export const listLMatches = () => [];" > "$CLONE/.github/scripts/release-pr-body.mjs"
run_script 12
check "exit 3" $(exits 3)
check "no merge" $(no_merge)
git -C "$CLONE" checkout -q -- .github

new_case "List L is fetched fresh: a pattern added on develop after the clone counts"
files docs/new-guard.md > "$FAKE_GH_DIR/files.1.json"
echo "docs/new-guard.md" >> "$ORIGIN/.github/list-l.txt"
commit_origin "add a pattern"
run_script 12
check "exit 3" $(exits 3)
check "no merge" $(no_merge)

# ---- fail closed: any doubt about the list or the files means no merge ----
new_case "the file list cannot be read"
rm "$FAKE_GH_DIR/files.1.json"
run_script 12
check "exit 5" $(exits 5)
check "reason" $(has "result=error pr=12 head=$HEAD_SHA reason=cannot_read_the_changed_files")
check "no merge" $(no_merge)

new_case "the file list is shorter than the PR's file count"
pr_json OPEN develop 3001 > "$FAKE_GH_DIR/pr.1.json"
run_script 12
check "exit 5" $(exits 5)
check "reason" $(has "reason=cannot_check_List_L")
check "no merge" $(no_merge)

new_case "the file list cannot be read while auto-merge is on: it is turned off"
pr_json OPEN develop 1 '{"enabledAt":"2026-12-10T06:00:00Z"}' > "$FAKE_GH_DIR/pr.1.json"
rm "$FAKE_GH_DIR/files.1.json"
run_script 12
check "exit 5" $(exits 5)
check "auto-merge disabled" $(called "pr merge 12 --repo $REPO --disable-auto")

new_case "the PR cannot be read"
rm "$FAKE_GH_DIR/pr.1.json"
run_script 12
check "exit 5" $(exits 5)
check "no merge" $(no_merge)

new_case "a head that is not a commit id"
pr_json OPEN develop 1 null 'main' > "$FAKE_GH_DIR/pr.1.json"
run_script 12
check "exit 5" $(exits 5)
check "no merge" $(no_merge)

new_case "List L on develop holds no pattern"
echo "# all comments" > "$ORIGIN/.github/list-l.txt"
commit_origin "empty list"
run_script 12
check "exit 5" $(exits 5)
check "no merge" $(no_merge)

new_case "List L is gone from develop"
rm "$ORIGIN/.github/list-l.txt"
commit_origin "no list"
run_script 12
check "exit 5" $(exits 5)
check "reason" $(has "reason=cannot_read_List_L_from_origin/develop")
check "no merge" $(no_merge)
cp "$WORK/list-l.keep" "$ORIGIN/.github/list-l.txt"
commit_origin "restore the list"

new_case "origin cannot be fetched: a stale copy of List L is not used"
mv "$ORIGIN" "$ORIGIN.away"
run_script 12
check "exit 5" $(exits 5)
check "reason" $(has "reason=cannot_fetch_origin/develop")
check "no merge" $(no_merge)
mv "$ORIGIN.away" "$ORIGIN"

# ---- the fallback: GitHub refuses auto-merge because nothing is left to wait for ----
MERGE_CALL="pr merge 12 --repo $REPO --merge --match-head-commit $HEAD_SHA"
WATCH_CALL="pr checks 12 --repo $REPO --watch --fail-fast"
CLEAN_ERR="GraphQL: Pull request Pull request is in clean status (enablePullRequestAutoMerge)"
refused_as_clean() {
  echo "$CLEAN_ERR" > "$FAKE_GH_DIR/auto.err"
  echo '[{"name":"check","bucket":"pass"}]' > "$FAKE_GH_DIR/checks.1.json"
}
merged_nothing() { [ "$(called "$MERGE_CALL")" = 1 ]; echo $?; }

new_case "an immediate merge is reported as merged, not as waiting"
pr_json MERGED develop 1 > "$FAKE_GH_DIR/pr.2.json"
run_script 12
check "exit 0" $(exits 0)
check "result line" $(last_line "merge-into-develop: result=merged pr=12 head=$HEAD_SHA")

new_case "clean status: waits for the check to appear and finish, then merges the checked head"
refused_as_clean
echo '[]' > "$FAKE_GH_DIR/checks.1.json"
echo '[{"name":"test","bucket":"pass"}]' > "$FAKE_GH_DIR/checks.2.json"
echo '[{"name":"check","bucket":"pending"}]' > "$FAKE_GH_DIR/checks.3.json"
echo '[{"name":"check","bucket":"pass"}]' > "$FAKE_GH_DIR/checks.4.json"
run_script 12
check "exit 0" $(exits 0)
check "watched the checks" $(called "$WATCH_CALL")
check "merged, pinned to the head" $(called "$MERGE_CALL")
check "looked three times for the check, once after the watch" $([ "$(cat "$FAKE_GH_DIR/checks.count")" = 4 ]; echo $?)
check "result line" $(last_line "merge-into-develop: result=merged pr=12 head=$HEAD_SHA")
check "no forbidden call" $(never_forbidden)

new_case "unstable status takes the same path"
refused_as_clean
echo "GraphQL: Pull request Pull request is in unstable status (enablePullRequestAutoMerge)" > "$FAKE_GH_DIR/auto.err"
run_script 12
check "exit 0" $(exits 0)
check "merged" $(called "$MERGE_CALL")

new_case "near miss: another refusal of auto-merge does not fall back to a direct merge"
refused_as_clean
echo "GraphQL: Pull request Auto merge is not allowed for this repository (enablePullRequestAutoMerge)" > "$FAKE_GH_DIR/auto.err"
run_script 12
check "exit 5" $(exits 5)
check "reason" $(has "result=error pr=12 head=$HEAD_SHA reason=gh_refused_auto_merge")
check "no direct merge" $(merged_nothing)

new_case "near miss: a dirty (conflicting) PR is not a clean one"
refused_as_clean
echo "GraphQL: Pull request Pull request is in dirty status (enablePullRequestAutoMerge)" > "$FAKE_GH_DIR/auto.err"
run_script 12
check "exit 5" $(exits 5)
check "no direct merge" $(merged_nothing)

new_case "a failing check: nothing is merged"
refused_as_clean
echo 1 > "$FAKE_GH_DIR/watch.exit"
run_script 12
check "exit 1" $(exits 1)
check "result line" $(last_line "merge-into-develop: result=checks-failed pr=12 head=$HEAD_SHA")
check "no direct merge" $(merged_nothing)

new_case "near miss: checks with similar names are not the required check, which never appears"
refused_as_clean
echo '[{"name":"checks","bucket":"pass"},{"name":"check / e2e (1)","bucket":"pass"}]' > "$FAKE_GH_DIR/checks.1.json"
MERGE_APPEAR_SECONDS=2 MERGE_POLL_SECONDS=1 run_script 12
check "exit 1" $(exits 1)
check "reason" $(has "result=checks-failed pr=12 head=$HEAD_SHA reason=required_check_never_appeared")
check "no direct merge" $(merged_nothing)

new_case "a required check that was skipped did not pass"
refused_as_clean
echo '[{"name":"check","bucket":"skipping"}]' > "$FAKE_GH_DIR/checks.1.json"
run_script 12
check "exit 1" $(exits 1)
check "reason" $(has "reason=required_check_did_not_pass")
check "no direct merge" $(merged_nothing)

new_case "the PR is retargeted to main while the checks run"
refused_as_clean
pr_json OPEN main 1 > "$FAKE_GH_DIR/pr.2.json"
run_script 12
check "exit 2" $(exits 2)
check "reason" $(has "reason=base_is_main")
check "no direct merge" $(merged_nothing)

new_case "GitHub refuses the final merge (the head moved)"
refused_as_clean
echo "GraphQL: Head branch was modified" > "$FAKE_GH_DIR/merge.err"
run_script 12
check "exit 5" $(exits 5)
check "result line" $(last_line "merge-into-develop: result=error pr=12 head=$HEAD_SHA reason=gh_refused_the_merge")

# ---- end of cases ----
if [ "$FAIL" -eq 0 ]; then
  echo "test-merge-into-develop: all $PASS checks passed"
  exit 0
fi
echo "test-merge-into-develop: $FAIL of $((PASS + FAIL)) checks failed"
exit 1

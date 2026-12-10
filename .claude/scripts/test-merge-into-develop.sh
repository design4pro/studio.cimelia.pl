#!/usr/bin/env bash
# Tests for merge-into-develop.sh with a fake `gh` first on PATH and a throwaway git "origin": no network, no GitHub
# login, no real PR.
# Run: .claude/scripts/test-merge-into-develop.sh   (exit 0 and "all ... passed" on success)
# Not covered here: the real `gh` output, and GitHub's own refs/pull/<n>/head and refusals.

set -u
set -o pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
ROOT="$(cd "$HERE/../.." && pwd -P)"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/merge-into-develop-test.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT

HEAD_SHA="unset"
REPO="design4pro/studio.cimelia.pl"

# A throwaway origin whose develop holds the real List L, the real matcher and the script under test, and a clone that
# runs the script.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
ORIGIN="$WORK/origin"
CLONE="$WORK/clone"
commit_origin() { git -C "$ORIGIN" add -A && git -C "$ORIGIN" -c user.name=test -c user.email=test@example.invalid commit -qm "$1"; }
git init -q -b develop "$ORIGIN"
mkdir -p "$ORIGIN/.github/scripts" "$ORIGIN/.github/workflows" "$ORIGIN/.claude/scripts" "$ORIGIN/app/routes"
cp "$ROOT/.github/list-l.txt" "$ORIGIN/.github/list-l.txt"
cp "$ROOT/.github/scripts/release-pr-body.mjs" "$ORIGIN/.github/scripts/release-pr-body.mjs"
cp "$HERE/merge-into-develop.sh" "$ORIGIN/.claude/scripts/merge-into-develop.sh"
echo "name: CI" > "$ORIGIN/.github/workflows/ci.yml"
echo "export default null;" > "$ORIGIN/app/routes/home.tsx"
commit_origin seed
git clone -q "$ORIGIN" "$CLONE"
SCRIPT="$CLONE/.claude/scripts/merge-into-develop.sh"

mkdir -p "$WORK/bin"
# The fake gh logs every call and answers from files in $FAKE_GH_DIR:
#   pr.<n>.json, checks.<n>.json (the n-th call, the last file repeats); after-watch.json (what `pr view` answers once
#   the checks were watched); merge.err (the merge fails with this stderr); watch.exit (exit code of
#   `pr checks --watch`). `--disable-auto` makes later `pr view` answers show auto-merge off, unless disable.fail (it
#   fails) or disable.noop (it says it worked) is there. view.fail-after-disable: `pr view` fails from then on.
#   A merge that works makes later `pr view` answers show state MERGED, unless merge.noop (it exits 0 and merges
#   nothing) is there. view.fail-after-merge: `pr view` fails from then on.
# `--admin`, `--auto`, and any other subcommand, is logged as FORBIDDEN and fails.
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
case " $* " in *" --admin"* | *" --force"* | *" --auto "*) forbidden "$@" ;; esac
case "$1 ${2:-}" in
  "pr view")
    [ -f "$dir/disabled" ] && [ -f "$dir/view.fail-after-disable" ] && exit 1
    [ -f "$dir/merge-ran" ] && [ -f "$dir/view.fail-after-merge" ] && exit 1
    if [ -f "$dir/watched" ] && [ -f "$dir/after-watch.json" ]; then json="$(cat "$dir/after-watch.json")"; else json="$(serve pr)" || exit 1; fi
    if [ -f "$dir/merge-ran" ] && [ ! -f "$dir/merge.noop" ]; then json="$(jq -c '.state = "MERGED"' <<< "$json")"; fi
    if [ -f "$dir/disabled" ]; then jq -c 'if .state == "MERGED" then . else .autoMergeRequest = null end' <<< "$json"; else printf '%s\n' "$json"; fi
    ;;
  "pr checks")
    case " $* " in
      *" --watch "*) : > "$dir/watched"; exit "$(cat "$dir/watch.exit" 2> /dev/null || echo 0)" ;;
      *) serve checks ;;
    esac
    ;;
  "pr merge")
    case " $* " in
      *" --disable-auto "*)
        if [ -f "$dir/disable.fail" ]; then echo "GraphQL: cannot disable auto-merge" >&2; exit 1; fi
        [ -f "$dir/disable.noop" ] || : > "$dir/disabled"
        ;;
      *)
        if [ -f "$dir/merge.err" ]; then cat "$dir/merge.err" >&2; exit 1; fi
        : > "$dir/merge-ran"
        ;;
    esac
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

# pr_json <state> <base> [autoMergeRequest json] [head]
pr_json() {
  echo "{\"state\":\"$1\",\"baseRefName\":\"$2\",\"autoMergeRequest\":${3:-null},\"headRefOid\":\"${4:-$HEAD_SHA}\"}"
}

# pr_head <command...>: PR 12 becomes one commit on top of develop, made by <command> run in the origin's work tree.
# Sets HEAD_SHA, and the fake GitHub reports an open PR into develop with that head.
pr_head() {
  git -C "$ORIGIN" checkout -q -B pr-work develop
  (cd "$ORIGIN" && "$@")
  commit_origin "PR of case $CASE"
  HEAD_SHA="$(git -C "$ORIGIN" rev-parse HEAD)"
  git -C "$ORIGIN" update-ref refs/pull/12/head HEAD
  git -C "$ORIGIN" checkout -q develop
  pr_json OPEN develop > "$FAKE_GH_DIR/pr.1.json"
}
# change <path...>: edit or create these files.
change() {
  local p
  for p in "$@"; do mkdir -p "$(dirname "$p")" && echo "case $CASE" >> "$p"; done
}

# new_case <name>: fresh fixture dir with defaults (open PR into develop, one app file, the check passed).
new_case() {
  CASE=$((CASE + 1))
  NAME="$1"
  export FAKE_GH_DIR="$WORK/case$CASE"
  mkdir -p "$FAKE_GH_DIR"
  : > "$FAKE_GH_DIR/calls.log"
  echo '[{"name":"check","bucket":"pass"}]' > "$FAKE_GH_DIR/checks.1.json"
  pr_head change app/routes/home.tsx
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

merge_call() { echo "pr merge 12 --repo $REPO --merge --match-head-commit $HEAD_SHA"; }
merged_nothing() { [ "$(called "$(merge_call)")" = 1 ]; echo $?; }
WATCH_CALL="pr checks 12 --repo $REPO --watch --fail-fast"
DISABLE_CALL="pr merge 12 --repo $REPO --disable-auto"
AUTO_ON='{"enabledAt":"2026-12-10T06:00:00Z"}'

new_case "clean PR: waits for the checks, then merges the head that was checked"
run_script 12
check "exit 0" $(exits 0)
check "watched the checks" $(called "$WATCH_CALL")
check "merge pinned to the head" $(called "$(merge_call)")
check "result line" $(last_line "merge-into-develop: result=merged pr=12 head=$HEAD_SHA")
check "no forbidden call, so never --auto" $(never_forbidden)

new_case "wrong base: a release PR into main is refused"
pr_json OPEN main > "$FAKE_GH_DIR/pr.1.json"
run_script 12
check "exit 2" $(exits 2)
check "reason names the base" $(has "result=refused pr=12 head=$HEAD_SHA reason=base_is_main")
check "no merge call at all" $(! grep -q '^pr merge' "$FAKE_GH_DIR/calls.log"; echo $?)

new_case "near miss: a base that only starts with develop is refused"
pr_json OPEN develop-2 > "$FAKE_GH_DIR/pr.1.json"
run_script 12
check "exit 2" $(exits 2)
check "no merge" $(no_merge)

new_case "a PR that is not open is refused"
pr_json CLOSED develop > "$FAKE_GH_DIR/pr.1.json"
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

# ---- List L, read from the diff of the pinned commit ----
new_case "List L: a migration is left to the user"
pr_head change app/routes/home.tsx migrations/0008_amused_doorman.sql
run_script 12
check "exit 3" $(exits 3)
check "the path is printed" $(has "list-l: migrations/0008_amused_doorman.sql")
check "the app file is not" $([ "$(has 'home.tsx')" = 1 ]; echo $?)
check "result line" $(last_line "merge-into-develop: result=list-l pr=12 head=$HEAD_SHA")
check "nothing merged" $(no_merge)

new_case "List L: auto-merge that is already on is turned off"
pr_head change .github/workflows/ci.yml
pr_json OPEN develop "$AUTO_ON" > "$FAKE_GH_DIR/pr.1.json"
run_script 12
check "exit 3" $(exits 3)
check "auto-merge disabled" $(called "$DISABLE_CALL")
check "nothing merged" $(no_merge)

new_case "List L: auto-merge that cannot be turned off is an error"
pr_head change package.json
pr_json OPEN develop "$AUTO_ON" > "$FAKE_GH_DIR/pr.1.json"
: > "$FAKE_GH_DIR/disable.fail"
run_script 12
check "exit 5" $(exits 5)
check "says auto-merge is still on" $(has "result=error pr=12 head=$HEAD_SHA reason=auto-merge_is_still_on")
check "the path is printed" $(has "list-l: package.json")

move_ci_out_of_github() { mkdir -p docs && git mv .github/workflows/ci.yml docs/old-ci.yml; }
new_case "List L: the old path of a renamed file counts"
pr_head move_ci_out_of_github
run_script 12
check "exit 3" $(exits 3)
check "the old path is printed" $(has "list-l: .github/workflows/ci.yml")
check "nothing merged" $(no_merge)

more_files_than_the_api_lists() {
  local i
  mkdir -p app/gen
  for ((i = 1; i <= 3000; i++)); do : > "app/gen/f$i.ts"; done
  change wrangler.jsonc
}
new_case "List L: a path in a PR of more than 3000 files counts"
pr_head more_files_than_the_api_lists
run_script 12
check "exit 3" $(exits 3)
check "the path is printed" $(has "list-l: wrangler.jsonc")
check "nothing merged" $(no_merge)

new_case "List L: a non-ASCII path counts (git quotes it unless asked for raw names)"
pr_head change "migrations/0009_żółw.sql"
run_script 12
check "exit 3" $(exits 3)
check "nothing merged" $(no_merge)

new_case "List L: a path with a newline in it counts, and prints on one line"
pr_head change $'migrations/a\nb.sql'
run_script 12
check "exit 3" $(exits 3)
check "printed on one line" $(has "list-l: migrations/a?b.sql")
check "nothing merged" $(no_merge)

new_case "List L: diff.relative in the checkout's git config hides no path"
pr_head change wrangler.jsonc
git -C "$CLONE" config diff.relative true
run_script 12
check "exit 3" $(exits 3)
check "nothing merged" $(no_merge)
git -C "$CLONE" config --unset diff.relative

new_case "near misses: paths that only look like List L are merged"
pr_head change app/migrations.ts docs/migrations/0001.sql wrangler.jsonc.md app/package.json test/deploy/smoke.test.ts
run_script 12
check "exit 0" $(exits 0)
check "merged" $(called "$(merge_call)")

new_case "near miss: a List L file that only develop changed since the PR branched is not the PR's"
echo "// develop moved" >> "$ORIGIN/wrangler.jsonc"
commit_origin "develop changes a List L file"
run_script 12
check "exit 0" $(exits 0)
check "merged" $(called "$(merge_call)")

new_case "List L comes from origin/develop, not from the checked-out branch, and so does the matcher"
pr_head change migrations/0009_x.sql
cp "$CLONE/.github/list-l.txt" "$WORK/list-l.keep"
echo "nothing/**" > "$CLONE/.github/list-l.txt"
echo "export const parseListL = () => ['nothing']; export const listLMatches = () => [];" > "$CLONE/.github/scripts/release-pr-body.mjs"
run_script 12
check "exit 3" $(exits 3)
check "nothing merged" $(no_merge)
git -C "$CLONE" checkout -q -- .github

new_case "List L is fetched fresh: a pattern added on develop after the clone counts"
pr_head change docs/new-guard.md
echo "docs/new-guard.md" >> "$ORIGIN/.github/list-l.txt"
commit_origin "add a pattern"
run_script 12
check "exit 3" $(exits 3)
check "nothing merged" $(no_merge)

# ---- fail closed: any doubt about the list or the files means no merge ----
new_case "the PR head cannot be fetched"
git -C "$ORIGIN" update-ref -d refs/pull/12/head
run_script 12
check "exit 5" $(exits 5)
check "reason" $(has "result=error pr=12 head=$HEAD_SHA reason=cannot_fetch_the_PR_head")
check "nothing merged" $(no_merge)

new_case "the fetched head is not the commit GitHub names"
pr_json OPEN develop null 1111111111111111111111111111111111111111 > "$FAKE_GH_DIR/pr.1.json"
run_script 12
check "exit 5" $(exits 5)
check "reason" $(has "reason=fetched_head_differs")
check "no merge" $(no_merge)

new_case "the PR head cannot be fetched while auto-merge is on: it is turned off"
git -C "$ORIGIN" update-ref -d refs/pull/12/head
pr_json OPEN develop "$AUTO_ON" > "$FAKE_GH_DIR/pr.1.json"
run_script 12
check "exit 5" $(exits 5)
check "auto-merge disabled" $(called "$DISABLE_CALL")

new_case "the PR cannot be read"
rm "$FAKE_GH_DIR/pr.1.json"
run_script 12
check "exit 5" $(exits 5)
check "nothing merged" $(no_merge)

new_case "a head that is not a commit id"
pr_json OPEN develop null 'main' > "$FAKE_GH_DIR/pr.1.json"
run_script 12
check "exit 5" $(exits 5)
check "nothing merged" $(no_merge)

new_case "List L on develop holds no pattern"
echo "# all comments" > "$ORIGIN/.github/list-l.txt"
commit_origin "empty list"
run_script 12
check "exit 5" $(exits 5)
check "reason" $(has "reason=cannot_check_List_L")
check "nothing merged" $(no_merge)

new_case "List L is gone from develop"
rm "$ORIGIN/.github/list-l.txt"
commit_origin "no list"
run_script 12
check "exit 5" $(exits 5)
check "reason" $(has "reason=cannot_read_List_L_from_origin/develop")
check "nothing merged" $(no_merge)
cp "$WORK/list-l.keep" "$ORIGIN/.github/list-l.txt"
commit_origin "restore the list"

new_case "origin cannot be fetched: a stale copy of List L is not used"
mv "$ORIGIN" "$ORIGIN.away"
run_script 12
check "exit 5" $(exits 5)
check "reason" $(has "reason=cannot_fetch_origin/develop")
check "nothing merged" $(no_merge)
mv "$ORIGIN.away" "$ORIGIN"

# ---- waiting for the checks, then merging ----
new_case "waits for the required check to appear and finish, then merges the checked head"
echo '[]' > "$FAKE_GH_DIR/checks.1.json"
echo '[{"name":"test","bucket":"pass"}]' > "$FAKE_GH_DIR/checks.2.json"
echo '[{"name":"check","bucket":"pending"}]' > "$FAKE_GH_DIR/checks.3.json"
echo '[{"name":"check","bucket":"pass"}]' > "$FAKE_GH_DIR/checks.4.json"
run_script 12
check "exit 0" $(exits 0)
check "watched the checks" $(called "$WATCH_CALL")
check "merged, pinned to the head" $(called "$(merge_call)")
check "looked three times for the check, once after the watch" $([ "$(cat "$FAKE_GH_DIR/checks.count")" = 4 ]; echo $?)
check "result line" $(last_line "merge-into-develop: result=merged pr=12 head=$HEAD_SHA")
check "no forbidden call" $(never_forbidden)

new_case "a failing check: nothing is merged"
echo 1 > "$FAKE_GH_DIR/watch.exit"
run_script 12
check "exit 1" $(exits 1)
check "result line" $(last_line "merge-into-develop: result=checks-failed pr=12 head=$HEAD_SHA")
check "no merge" $(merged_nothing)

new_case "near miss: checks with similar names are not the required check, which never appears"
echo '[{"name":"checks","bucket":"pass"},{"name":"check / e2e (1)","bucket":"pass"}]' > "$FAKE_GH_DIR/checks.1.json"
MERGE_APPEAR_SECONDS=2 MERGE_POLL_SECONDS=1 run_script 12
check "exit 1" $(exits 1)
check "reason" $(has "result=checks-failed pr=12 head=$HEAD_SHA reason=required_check_never_appeared")
check "no merge" $(merged_nothing)

new_case "a required check that was skipped did not pass"
echo '[{"name":"check","bucket":"skipping"}]' > "$FAKE_GH_DIR/checks.1.json"
run_script 12
check "exit 1" $(exits 1)
check "reason" $(has "reason=required_check_did_not_pass")
check "no merge" $(merged_nothing)

new_case "the head moves after its files were checked: nothing is merged"
pr_json OPEN develop null 1111111111111111111111111111111111111111 > "$FAKE_GH_DIR/after-watch.json"
run_script 12
check "exit 5" $(exits 5)
check "result line" $(last_line "merge-into-develop: result=error pr=12 head=$HEAD_SHA reason=head_moved")
check "no merge of any commit" $(no_merge)

new_case "the PR is retargeted to main while the checks run"
pr_json OPEN main > "$FAKE_GH_DIR/after-watch.json"
run_script 12
check "exit 5" $(exits 5)
check "reason" $(has "result=error pr=12 head=$HEAD_SHA reason=base_is_main")
check "no merge" $(no_merge)

new_case "the PR is closed while the checks run"
pr_json CLOSED develop > "$FAKE_GH_DIR/after-watch.json"
run_script 12
check "exit 5" $(exits 5)
check "reason" $(has "reason=state_is_CLOSED")
check "no merge" $(no_merge)

new_case "GitHub refuses the final merge"
echo "GraphQL: Head branch was modified" > "$FAKE_GH_DIR/merge.err"
run_script 12
check "exit 5" $(exits 5)
check "result line" $(last_line "merge-into-develop: result=error pr=12 head=$HEAD_SHA reason=gh_refused_the_merge")

# ---- the script merges only when it is the copy that is on develop ----
new_case "a local edit of the script: it refuses to merge"
echo "# a local edit" >> "$SCRIPT"
pr_json OPEN develop "$AUTO_ON" > "$FAKE_GH_DIR/pr.1.json"
run_script 12
check "exit 5" $(exits 5)
check "reason" $(has "result=error pr=12 head=$HEAD_SHA reason=script_differs_from_origin/develop")
check "auto-merge disabled" $(called "$DISABLE_CALL")
check "nothing merged" $(no_merge)
git -C "$CLONE" checkout -q -- .claude

new_case "develop holds a newer script than the checkout: it refuses to merge"
echo "# a newer version" >> "$ORIGIN/.claude/scripts/merge-into-develop.sh"
commit_origin "newer script"
run_script 12
check "exit 5" $(exits 5)
check "reason" $(has "reason=script_differs_from_origin/develop")
check "nothing merged" $(no_merge)

new_case "develop does not hold the script: it refuses to merge"
rm "$ORIGIN/.claude/scripts/merge-into-develop.sh"
commit_origin "no script"
run_script 12
check "exit 5" $(exits 5)
check "reason" $(has "reason=script_is_not_on_origin/develop")
check "nothing merged" $(no_merge)
cp "$SCRIPT" "$ORIGIN/.claude/scripts/merge-into-develop.sh"
commit_origin "restore the script"

new_case "the restored script merges again, started by a relative path"
OUT="$(cd "$CLONE/.claude" && PATH="$WORK/bin:$PATH" MERGE_POLL_SECONDS=0 bash scripts/merge-into-develop.sh 12 2> "$FAKE_GH_DIR/stderr.log")"
CODE=$?
check "exit 0" $(exits 0)
check "merged" $(called "$(merge_call)")

# ---- auto-merge is off after every run that merged nothing ----
# disabled_after_watch: --disable-auto was called after the wait for the checks, not only before it.
disabled_after_watch() {
  awk -v watch="$WATCH_CALL" -v off="$DISABLE_CALL" '$0 == watch { w = NR } $0 == off { d = NR } END { exit !(w && d > w) }' "$FAKE_GH_DIR/calls.log"
  echo $?
}

new_case "auto-merge found on is turned off before the wait, and the script merges by itself"
pr_json OPEN develop "$AUTO_ON" > "$FAKE_GH_DIR/pr.1.json"
run_script 12
check "exit 0" $(exits 0)
check "turned off before the wait" $(awk -v watch="$WATCH_CALL" -v off="$DISABLE_CALL" '$0 == off && !d { d = NR } $0 == watch { w = NR } END { exit !(d && w > d) }' "$FAKE_GH_DIR/calls.log"; echo $?)
check "merged" $(called "$(merge_call)")

new_case "List L: auto-merge is turned off even when the first read showed it off"
pr_head change wrangler.jsonc
run_script 12
check "exit 3" $(exits 3)
check "auto-merge disabled" $(called "$DISABLE_CALL")

new_case "a failing check turns auto-merge off"
echo 1 > "$FAKE_GH_DIR/watch.exit"
run_script 12
check "exit 1" $(exits 1)
check "disabled again on the way out" $(disabled_after_watch)

new_case "a moved head turns auto-merge off"
pr_json OPEN develop "$AUTO_ON" 1111111111111111111111111111111111111111 > "$FAKE_GH_DIR/after-watch.json"
run_script 12
check "exit 5" $(exits 5)
check "disabled again on the way out" $(disabled_after_watch)

new_case "a --disable-auto that fails because auto-merge is not on is ignored"
pr_head change wrangler.jsonc
: > "$FAKE_GH_DIR/disable.fail"
run_script 12
check "exit 3" $(exits 3)
check "result line" $(last_line "merge-into-develop: result=list-l pr=12 head=$HEAD_SHA")

new_case "a --disable-auto that says it worked while auto-merge stays on is an error"
pr_head change wrangler.jsonc
pr_json OPEN develop "$AUTO_ON" > "$FAKE_GH_DIR/pr.1.json"
: > "$FAKE_GH_DIR/disable.noop"
run_script 12
check "exit 5" $(exits 5)
check "reason" $(has "reason=auto-merge_is_still_on")
check "nothing merged" $(no_merge)

new_case "auto-merge cannot be confirmed off: nothing is merged"
: > "$FAKE_GH_DIR/view.fail-after-disable"
run_script 12
check "exit 5" $(exits 5)
check "reason" $(has "reason=auto-merge_is_still_on_or_unknown")
check "nothing merged" $(no_merge)

# ---- the PR is merged by something else during the run ----
# As on GitHub (PR #200): a merged PR keeps its autoMergeRequest, and --disable-auto on it fails.
# merged_json [base] [head]
merged_json() { pr_json MERGED "${1:-develop}" "$AUTO_ON" "${2:-$HEAD_SHA}"; }
merged_elsewhere_line() { last_line "merge-into-develop: result=merged-elsewhere pr=12 head=$HEAD_SHA"; }

new_case "auto-merge merged the checked head while the script waited: success"
merged_json > "$FAKE_GH_DIR/after-watch.json"
: > "$FAKE_GH_DIR/disable.fail"
run_script 12
check "exit 0" $(exits 0)
check "result line" $(merged_elsewhere_line)
check "the script merged nothing itself" $(no_merge)

new_case "merged just before the final merge, which GitHub then refuses: success"
pr_json OPEN develop > "$FAKE_GH_DIR/pr.3.json"
merged_json > "$FAKE_GH_DIR/pr.4.json"
echo "GraphQL: Pull Request is not mergeable" > "$FAKE_GH_DIR/merge.err"
run_script 12
check "exit 0" $(exits 0)
check "tried to merge" $(called "$(merge_call)")
check "result line" $(merged_elsewhere_line)

# loud <how>: exit 5, and the reason says the PR was merged outside the script.
loud() {
  check "exit 5" $(exits 5)
  check "result line" $(last_line "merge-into-develop: result=error pr=12 head=$HEAD_SHA reason=merged_outside_the_script,_$1")
}

new_case "merged between the List L check and the wait, before the checks were seen to pass: loud"
merged_json > "$FAKE_GH_DIR/pr.2.json"
: > "$FAKE_GH_DIR/disable.fail"
run_script 12
loud before_the_checks_passed
check "the script merged nothing itself" $(no_merge)

# gh may exit 0 for a PR that something else has already merged, so its exit status proves nothing.
new_case "gh pr merge exits 0, but the PR was merged with another head: loud"
pr_json OPEN develop > "$FAKE_GH_DIR/pr.3.json"
merged_json develop 1111111111111111111111111111111111111111 > "$FAKE_GH_DIR/pr.4.json"
run_script 12
check "tried to merge" $(called "$(merge_call)")
loud with_another_head

new_case "gh pr merge exits 0, but the PR was merged into another base: loud"
pr_json OPEN develop > "$FAKE_GH_DIR/pr.3.json"
merged_json main > "$FAKE_GH_DIR/pr.4.json"
run_script 12
loud into_base_main

new_case "gh pr merge exits 0, but the PR stays open: not reported as merged"
: > "$FAKE_GH_DIR/merge.noop"
run_script 12
check "exit 5" $(exits 5)
check "result line" $(last_line "merge-into-develop: result=error pr=12 head=$HEAD_SHA reason=merge_not_confirmed,_state_is_OPEN")

new_case "gh pr merge exits 0, but the PR cannot be read afterwards: not reported as merged"
: > "$FAKE_GH_DIR/view.fail-after-merge"
run_script 12
check "exit 5" $(exits 5)
check "result line" $(last_line "merge-into-develop: result=error pr=12 head=$HEAD_SHA reason=auto-merge_is_still_on_or_unknown,_cannot_confirm_the_merge")

new_case "merged with another head than the checked one: loud"
merged_json develop 1111111111111111111111111111111111111111 > "$FAKE_GH_DIR/after-watch.json"
run_script 12
loud with_another_head

new_case "near miss: merged into a base that only starts with develop: loud"
merged_json develop-2 > "$FAKE_GH_DIR/after-watch.json"
run_script 12
loud into_base_develop-2

new_case "merged although it touches List L: loud"
pr_head change wrangler.jsonc
merged_json > "$FAKE_GH_DIR/pr.2.json"
: > "$FAKE_GH_DIR/disable.fail"
run_script 12
check "the path is printed" $(has "list-l: wrangler.jsonc")
loud although_it_touches_List_L

new_case "merged although a check failed: loud"
echo 1 > "$FAKE_GH_DIR/watch.exit"
merged_json > "$FAKE_GH_DIR/after-watch.json"
run_script 12
loud although_the_checks_did_not_pass

new_case "merged before List L could be checked: loud"
git -C "$ORIGIN" update-ref -d refs/pull/12/head
merged_json > "$FAKE_GH_DIR/pr.2.json"
run_script 12
loud before_List_L_was_checked

# Once develop holds the head, the diff against develop is empty and would pass any PR.
new_case "merged before develop was fetched: the empty diff does not count as a passed List L check"
pr_head change wrangler.jsonc
git -C "$ORIGIN" -c user.name=test -c user.email=test@example.invalid merge -q --no-ff -m "merge PR 12" "$HEAD_SHA"
merged_json > "$FAKE_GH_DIR/pr.2.json"
run_script 12
loud before_List_L_was_checked

new_case "already merged when the script starts: refused, and says it was merged outside the script"
merged_json > "$FAKE_GH_DIR/pr.1.json"
run_script 12
check "exit 2" $(exits 2)
check "result line" $(last_line "merge-into-develop: result=refused pr=12 head=$HEAD_SHA reason=merged_outside_the_script,_before_this_run")
check "no merge call at all" $(! grep -q '^pr merge' "$FAKE_GH_DIR/calls.log"; echo $?)

# ---- end of cases ----
if [ "$FAIL" -eq 0 ]; then
  echo "test-merge-into-develop: all $PASS checks passed"
  exit 0
fi
echo "test-merge-into-develop: $FAIL of $((PASS + FAIL)) checks failed"
exit 1

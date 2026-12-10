#!/usr/bin/env bash
# Merge one PR into develop, unless it touches List L (.github/list-l.txt): the user merges those.
# Usage: .claude/scripts/merge-into-develop.sh <pr>
#
# Matt starts it in the background (Bash run_in_background) in the turn that opens the PR. It turns on auto-merge;
# when GitHub refuses because nothing is left to wait for, it waits for the required check itself and merges. Both
# merges are pinned to the head whose files were checked. It never uses --admin.
#
# stdout: one "list-l: <path>" line per List L path, then this result line, always last:
#   merge-into-develop: result=<auto-merge|merged|list-l|checks-failed|refused|error> pr=<n> head=<sha>
#     [reason=<text with _ for spaces>]
# Everything else goes to stderr.
#
# Exit codes:
#   0 auto-merge (GitHub merges when the checks pass) or merged
#   1 checks-failed: a check failed, or the required check did not pass or never appeared; nothing merged
#   2 refused: usage, or the PR is not open with base develop; nothing touched
#   3 list-l: the PR touches List L; nothing merged, auto-merge off
#   5 error: `gh`, `git` or the List L check failed, or GitHub refused the merge. When List L could not be checked,
#     auto-merge is turned off; reason=auto-merge_is_still_on... means that failed too.
#
# Environment (optional): MERGE_APPEAR_SECONDS (default 2700, the wait for the required check to appear),
# MERGE_POLL_SECONDS (default 30).
#
# Tests: .claude/scripts/test-merge-into-develop.sh (fake `gh` on PATH, no network).

set -u
set -o pipefail

REPO="design4pro/studio.cimelia.pl"
REQUIRED_CHECK="check"
APPEAR_SECONDS="${MERGE_APPEAR_SECONDS:-2700}"
POLL_SECONDS="${MERGE_POLL_SECONDS:-30}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
PR="${1:-}"
HEAD_SHA="unknown"

log() { echo "merge-into-develop: $*" >&2; }

# clean <text>: everything GitHub sends is data, not output.
clean() {
  local v
  v="$(printf '%s' "$1" | LC_ALL=C tr -c 'A-Za-z0-9._(),/-' '_')"
  printf '%s' "${v:0:200}"
}

# finish <exit-code> <result> [reason]: print the one result line, exit.
finish() {
  local line="merge-into-develop: result=$2 pr=$PR head=$HEAD_SHA"
  [ -n "${3:-}" ] && line="$line reason=$(clean "$3")"
  echo "$line"
  exit "$1"
}

case "$PR" in
  '' | *[!0-9]*) echo "usage: merge-into-develop.sh <pr>" >&2; PR="invalid"; finish 2 refused usage ;;
esac

# read_pr: leave the PR's JSON in PR_JSON.
read_pr() {
  PR_JSON="$(gh pr view "$PR" --repo "$REPO" --json state,baseRefName,headRefOid,autoMergeRequest,changedFiles)"
}
pr_field() { jq -r "$1" <<< "$PR_JSON"; }

# require_open_into_develop: refuse anything but an open PR whose base is develop.
require_open_into_develop() {
  local state base
  state="$(pr_field '.state // ""')"
  base="$(pr_field '.baseRefName // ""')"
  [ "$base" = "develop" ] || finish 2 refused "base_is_${base:-unknown}"
  [ "$state" = "OPEN" ] || finish 2 refused "state_is_${state:-unknown}"
}

# turn_auto_merge_off: succeeds when auto-merge is off afterwards.
turn_auto_merge_off() {
  [ "$(pr_field '.autoMergeRequest != null')" = "true" ] || return 0
  log "auto-merge is on: turning it off"
  gh pr merge "$PR" --repo "$REPO" --disable-auto >&2
}

# fail_closed <reason>: List L could not be checked, so nothing may merge, not even by an earlier auto-merge.
fail_closed() {
  turn_auto_merge_off || finish 5 error "auto-merge_is_still_on,_$1"
  finish 5 error "$1"
}

# list_l_hits: print the changed paths that are on List L, one per line. The list and the matcher both come from
# origin/develop, so the PR cannot change the rule that judges it.
list_l_hits() {
  gh api --paginate "repos/$REPO/pulls/$PR/files?per_page=100" --jq '.[] | {filename, previous_filename} | @json' \
    > "$TMP/files.ndjson" || return 10
  git -C "$HERE" fetch --quiet --no-tags origin '+refs/heads/develop:refs/remotes/origin/develop' >&2 || return 11
  git -C "$HERE" show refs/remotes/origin/develop:.github/list-l.txt > "$TMP/list-l.txt" || return 12
  git -C "$HERE" show refs/remotes/origin/develop:.github/scripts/release-pr-body.mjs > "$TMP/matcher.mjs" || return 13
  TMP="$TMP" FILE_COUNT="$(pr_field '.changedFiles')" node --input-type=module -e "$MATCH_JS"
}

# required_check_is <jq condition>: at least one check is named exactly $REQUIRED_CHECK, and each such check meets
# the condition. `gh pr checks` fails while a PR has no checks yet, so only its output counts.
required_check_is() {
  local json
  json="$(gh pr checks "$PR" --repo "$REPO" --json name,bucket 2> /dev/null)"
  jq -e --arg n "$REQUIRED_CHECK" "[.[] | select(.name == \$n)] | length > 0 and all(.[]; $1)" <<< "$json" > /dev/null 2>&1
}

# The required check is the last CI job, so it shows up only after the jobs it needs have ended.
wait_for_required_check() {
  local start=$SECONDS
  log "waiting for the check named $REQUIRED_CHECK (max ${APPEAR_SECONDS}s)"
  until required_check_is true; do
    [ $((SECONDS - start)) -lt "$APPEAR_SECONDS" ] || finish 1 checks-failed required_check_never_appeared
    sleep "$POLL_SECONDS"
  done
}

read -r -d '' MATCH_JS << 'JS' || true
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const { TMP, FILE_COUNT } = process.env;
const { parseListL, listLMatches } = await import(pathToFileURL(`${TMP}/matcher.mjs`).href);
const patterns = parseListL(readFileSync(`${TMP}/list-l.txt`, "utf8"));
if (patterns.length === 0) throw new Error("list-l.txt holds no pattern");
const files = readFileSync(`${TMP}/files.ndjson`, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));
// The files API stops at 3000 files, so a short list is not the whole PR.
if (files.length !== Number(FILE_COUNT)) throw new Error(`read ${files.length} of ${FILE_COUNT} changed files`);
const paths = files.flatMap((f) => {
  if (!f.filename) throw new Error("a changed file has no name");
  return [f.filename, f.previous_filename].filter(Boolean);
});
for (const hit of listLMatches(paths, patterns)) console.log(hit.replace(/[\x00-\x1f\x7f]/g, "?"));
JS

read_pr || finish 5 error cannot_read_the_PR
HEAD_SHA="$(clean "$(pr_field '.headRefOid // ""')")"
require_open_into_develop
[[ "$HEAD_SHA" =~ ^[0-9a-f]{40}$ ]] || fail_closed bad_head_commit

TMP="$(mktemp -d "${TMPDIR:-/tmp}/merge-into-develop.XXXXXX")" || fail_closed cannot_make_a_temp_dir
trap 'rm -rf "$TMP"' EXIT

HITS="$(list_l_hits)"
case $? in
  0) ;;
  10) fail_closed cannot_read_the_changed_files ;;
  11) fail_closed cannot_fetch_origin/develop ;;
  12) fail_closed cannot_read_List_L_from_origin/develop ;;
  13) fail_closed cannot_read_the_List_L_matcher_from_origin/develop ;;
  *) fail_closed cannot_check_List_L ;;
esac

if [ -n "$HITS" ]; then
  printf '%s\n' "$HITS" | sed 's/^/list-l: /'
  turn_auto_merge_off || finish 5 error auto-merge_is_still_on
  finish 3 list-l
fi

if AUTO_OUT="$(gh pr merge "$PR" --repo "$REPO" --auto --merge --match-head-commit "$HEAD_SHA" 2>&1)"; then
  # gh may merge at once instead of waiting.
  read_pr && [ "$(pr_field '.state')" = "MERGED" ] && finish 0 merged
  finish 0 auto-merge
fi
printf '%s\n' "$AUTO_OUT" >&2
# Only "nothing is left to wait for" is safe to answer with a direct merge.
case "$AUTO_OUT" in
  *"is in clean status"* | *"is in unstable status"*) ;;
  *) finish 5 error gh_refused_auto_merge ;;
esac

wait_for_required_check
gh pr checks "$PR" --repo "$REPO" --watch --fail-fast >&2 || finish 1 checks-failed
required_check_is '.bucket == "pass"' || finish 1 checks-failed required_check_did_not_pass

# The base can change while the checks run, and --match-head-commit does not guard it.
read_pr || finish 5 error cannot_read_the_PR
require_open_into_develop
gh pr merge "$PR" --repo "$REPO" --merge --match-head-commit "$HEAD_SHA" >&2 || finish 5 error gh_refused_the_merge
finish 0 merged

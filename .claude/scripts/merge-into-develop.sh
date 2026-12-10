#!/usr/bin/env bash
# Merge one PR into develop, unless it touches List L (.github/list-l.txt): the user merges those.
# Usage: .claude/scripts/merge-into-develop.sh <pr>
#
# Matt starts it in the background (Bash run_in_background) in the turn that opens the PR. It checks the files of the
# PR's head commit against List L, waits for the required check, and merges that same commit. It never uses --auto
# (auto-merge stays on across later pushes by anyone with write access: GitHub docs, "Automatically merging a pull
# request") or --admin. It runs only when it is byte for byte the copy on origin/develop.
#
# stdout: one "list-l: <path>" line per List L path, then this result line, always last:
#   merge-into-develop: result=<merged|merged-elsewhere|list-l|checks-failed|refused|error> pr=<n> head=<sha>
#     [reason=<text with _ for spaces>]
# Everything else goes to stderr.
#
# Exit codes:
#   0 merged: this script merged the PR, and a fresh read shows it merged into develop at the checked head
#     merged-elsewhere: something else merged it into develop during the run, at the head that passed the List L check,
#     after the checks were seen to pass
#   1 checks-failed: a check failed, or the required check did not pass or never appeared; nothing merged
#   2 refused: usage, or the PR is not open with base develop; nothing touched
#   3 list-l: the PR touches List L; nothing merged
#   5 error: something could not be checked, the head or the base changed, GitHub refused the merge, or the merge
#     could not be confirmed; nothing merged, as far as the script can tell
# A reason that starts with merged_outside_the_script means the PR IS merged, by something else, and the user needs to
# hear it: exit 5 when that happened during the run (another head or base, List L matched or was not checked, or the
# checks had not passed), exit 2 when it was merged before the run.
# After exit 1, 3 or 5 with the PR unmerged, auto-merge is off. reason=auto-merge_is_still_on_or_unknown... (exit 5)
# means that could not be confirmed.
#
# Environment (optional): MERGE_APPEAR_SECONDS (default 2700, the wait for the required check to appear),
# MERGE_POLL_SECONDS (default 30).
#
# Tests: .claude/scripts/test-merge-into-develop.sh (fake `gh` on PATH, no network).

set -u
set -o pipefail

REPO="design4pro/studio.cimelia.pl"
REQUIRED_CHECK="check"
DEVELOP="refs/remotes/origin/develop"
SELF=".claude/scripts/merge-into-develop.sh"
APPEAR_SECONDS="${MERGE_APPEAR_SECONDS:-2700}"
POLL_SECONDS="${MERGE_POLL_SECONDS:-30}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
PR="${1:-}"
HEAD_SHA="unknown"
LIST_L="unchecked" # then passed or matched
CHECKS="unchecked" # then passed or failed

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
  PR_JSON="$(gh pr view "$PR" --repo "$REPO" --json state,baseRefName,headRefOid,autoMergeRequest)"
}
pr_field() { jq -r "$1" <<< "$PR_JSON"; }

# exit_if_merged: when PR_JSON shows the PR as merged, someone else merged it, so end the run here. That is a success
# only if what went into develop is the commit that passed the List L check, and its checks were seen to pass.
exit_if_merged() {
  [ "$(pr_field '.state // ""')" = "MERGED" ] || return 0
  local base how
  base="$(pr_field '.baseRefName // ""')"
  if [ "$base" != "develop" ]; then
    how="into_base_${base:-unknown}"
  elif [ "$(pr_field '.headRefOid // ""')" != "$HEAD_SHA" ]; then
    how="with_another_head"
  elif [ "$LIST_L" = "matched" ]; then
    how="although_it_touches_List_L"
  elif [ "$LIST_L" != "passed" ]; then
    how="before_List_L_was_checked"
  elif [ "$CHECKS" = "failed" ]; then
    how="although_the_checks_did_not_pass"
  elif [ "$CHECKS" != "passed" ]; then
    how="before_the_checks_passed"
  else
    finish 0 merged-elsewhere
  fi
  finish 5 error "merged_outside_the_script,_$how"
}

# turn_auto_merge_off: succeeds only when a fresh read shows auto-merge off, and ends the run if that read shows the
# PR merged (a merged PR keeps its autoMergeRequest). The exit status of --disable-auto is ignored, because it may
# fail when auto-merge was never on (unverified).
turn_auto_merge_off() {
  log "turning auto-merge off"
  gh pr merge "$PR" --repo "$REPO" --disable-auto >&2
  read_pr || return 1
  exit_if_merged
  jq -e 'has("autoMergeRequest") and .autoMergeRequest == null' <<< "$PR_JSON" > /dev/null
}

# stop_unmerged <exit-code> <result> [reason]: the way out for List L and for anything unchecked. Nothing may merge
# afterwards, not even by an auto-merge that someone set earlier.
stop_unmerged() {
  [ "$2" = "checks-failed" ] && CHECKS="failed"
  turn_auto_merge_off || finish 5 error "auto-merge_is_still_on_or_unknown,_${3:-$2}"
  finish "$@"
}
fail_closed() { stop_unmerged 5 error "$1"; }

# changed_files: write the paths that $HEAD_SHA changes against develop to $TMP/files.z, NUL-separated. They come
# from the pinned commit itself, so a later push cannot change what was judged. --no-renames lists both paths of a
# rename, -z keeps unusual names unquoted, --no-relative overrides a `diff.relative` setting.
changed_files() {
  git -C "$HERE" diff --name-only --no-renames --no-relative --ignore-submodules=none -z \
    "$DEVELOP...$HEAD_SHA" > "$TMP/files.z"
}

# required_check_is <jq condition>: at least one check is named exactly $REQUIRED_CHECK, and each such check meets
# the condition. The exit status of `gh pr checks` is ignored and only its output counts: it exits non-zero while
# checks are pending (`gh pr checks --help`) and, unverified, while a PR has none yet.
required_check_is() {
  local json
  json="$(gh pr checks "$PR" --repo "$REPO" --json name,bucket 2> /dev/null)"
  jq -e --arg n "$REQUIRED_CHECK" "[.[] | select(.name == \$n)] | length > 0 and all(.[]; $1)" <<< "$json" > /dev/null 2>&1
}

# The required check needs the other CI jobs (.github/workflows/ci.yml), so it may show up only after they have ended
# (unverified).
wait_for_required_check() {
  local start=$SECONDS
  log "waiting for the check named $REQUIRED_CHECK (max ${APPEAR_SECONDS}s)"
  until required_check_is true; do
    [ $((SECONDS - start)) -lt "$APPEAR_SECONDS" ] || stop_unmerged 1 checks-failed required_check_never_appeared
    sleep "$POLL_SECONDS"
  done
}

read -r -d '' MATCH_JS << 'JS' || true
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const { TMP } = process.env;
const { parseListL, listLMatches } = await import(pathToFileURL(`${TMP}/matcher.mjs`).href);
const patterns = parseListL(readFileSync(`${TMP}/list-l.txt`, "utf8"));
if (patterns.length === 0) throw new Error("list-l.txt holds no pattern");
// Control characters and line separators become "?" before matching: the matcher's `.` skips line breaks.
const paths = readFileSync(`${TMP}/files.z`, "utf8")
  .split("\0")
  .filter(Boolean)
  .map((p) => p.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, "?"));
for (const hit of listLMatches(paths, patterns)) console.log(hit);
JS

read_pr || fail_closed cannot_read_the_PR
HEAD_SHA="$(clean "$(pr_field '.headRefOid // ""')")"
BASE="$(pr_field '.baseRefName // ""')"
STATE="$(pr_field '.state // ""')"
[ "$BASE" = "develop" ] || finish 2 refused "base_is_${BASE:-unknown}"
[ "$STATE" != "MERGED" ] || finish 2 refused merged_outside_the_script,_before_this_run
[ "$STATE" = "OPEN" ] || finish 2 refused "state_is_${STATE:-unknown}"

[[ "$HEAD_SHA" =~ ^[0-9a-f]{40}$ ]] || fail_closed bad_head_commit

TMP="$(mktemp -d "${TMPDIR:-/tmp}/merge-into-develop.XXXXXX")" || fail_closed cannot_make_a_temp_dir
trap 'rm -rf "$TMP"' EXIT

git -C "$HERE" fetch --quiet --no-tags origin "+refs/heads/develop:$DEVELOP" >&2 || fail_closed cannot_fetch_origin/develop
# Self-integrity: only the copy that is on develop may merge, so an edited or outdated one cannot skip a rule.
ON_DEVELOP="$(git -C "$HERE" rev-parse --verify --quiet "$DEVELOP:$SELF")" || fail_closed script_is_not_on_origin/develop
[ "$(git hash-object --no-filters "$0")" = "$ON_DEVELOP" ] || fail_closed script_differs_from_origin/develop

# GitHub serves a PR's head as refs/pull/<n>/head (probe 2026-12-10: `git ls-remote origin refs/pull/195/head`).
git -C "$HERE" fetch --quiet --no-tags origin "+refs/pull/$PR/head:refs/merge-into-develop/$PR" >&2 ||
  fail_closed cannot_fetch_the_PR_head
[ "$(git -C "$HERE" rev-parse --verify --quiet "refs/merge-into-develop/$PR")" = "$HEAD_SHA" ] ||
  fail_closed fetched_head_differs
# A head that develop already holds has an empty diff against it, which would pass any PR. git exits 1 for "not held".
git -C "$HERE" merge-base --is-ancestor "$HEAD_SHA" "$DEVELOP"
[ $? -eq 1 ] || fail_closed head_is_already_in_develop_or_unknown

# The list and the matcher both come from origin/develop, so the PR cannot change the rule that judges it.
git -C "$HERE" show "$DEVELOP:.github/list-l.txt" > "$TMP/list-l.txt" || fail_closed cannot_read_List_L_from_origin/develop
git -C "$HERE" show "$DEVELOP:.github/scripts/release-pr-body.mjs" > "$TMP/matcher.mjs" ||
  fail_closed cannot_read_the_List_L_matcher_from_origin/develop
changed_files || fail_closed cannot_read_the_changed_files
HITS="$(TMP="$TMP" node --input-type=module -e "$MATCH_JS")" || fail_closed cannot_check_List_L

if [ -n "$HITS" ]; then
  LIST_L="matched"
  printf '%s\n' "$HITS" | sed 's/^/list-l: /'
  stop_unmerged 3 list-l
fi
LIST_L="passed"

# An auto-merge set earlier would merge a later, unchecked push during the wait.
turn_auto_merge_off || finish 5 error auto-merge_is_still_on_or_unknown
wait_for_required_check
gh pr checks "$PR" --repo "$REPO" --watch --fail-fast >&2 || stop_unmerged 1 checks-failed
required_check_is '.bucket == "pass"' || stop_unmerged 1 checks-failed required_check_did_not_pass
CHECKS="passed"

# The head and the base can both change while the checks run. --match-head-commit guards only the head
# (`gh pr merge --help`, gh 2.106.0), so the base is read again.
read_pr || fail_closed cannot_read_the_PR
exit_if_merged
BASE="$(pr_field '.baseRefName // ""')"
STATE="$(pr_field '.state // ""')"
[ "$BASE" = "develop" ] || fail_closed "base_is_${BASE:-unknown}"
[ "$STATE" = "OPEN" ] || fail_closed "state_is_${STATE:-unknown}"
[ "$(pr_field '.headRefOid // ""')" = "$HEAD_SHA" ] || fail_closed head_moved
gh pr merge "$PR" --repo "$REPO" --merge --match-head-commit "$HEAD_SHA" >&2 || fail_closed gh_refused_the_merge

# gh may exit 0 without merging, for a PR that is already merged (unverified), so only a fresh read counts.
read_pr || fail_closed cannot_confirm_the_merge
STATE="$(pr_field '.state // ""')"
if [ "$STATE" = "MERGED" ] && [ "$(pr_field '.baseRefName // ""')" = "develop" ] &&
  [ "$(pr_field '.headRefOid // ""')" = "$HEAD_SHA" ]; then
  finish 0 merged
fi
exit_if_merged # merged, but not what was checked
fail_closed "merge_not_confirmed,_state_is_${STATE:-unknown}"

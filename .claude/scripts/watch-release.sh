#!/usr/bin/env bash
# Watch one release PR (develop -> main) from "waiting for the user's merge" to "the production Deploy run ended".
# Usage: .claude/scripts/watch-release.sh <release-pr-number>
#
# Matt starts it in the background (Bash run_in_background) when he hands the user the merge command; the harness
# wakes him when it exits. READ ONLY: it calls `gh pr view`, `gh run list` and `gh run view` and nothing else. It
# never merges, deploys, migrates, pushes or edits anything.
#
# `gh event listen` answers 403 for this account (docs/agents/issue-tracker.md), so the wait is one bounded loop of
# modest `gh` calls inside this script, one every WATCH_POLL_SECONDS. Swap the two `wait_*` loops if events arrive.
#
# Final line on stdout, key=value pairs separated by one space, nothing else on stdout:
#   watch-release: result=<deployed|failed|closed|timeout|error> pr=<n> [phase=<merge|run>] [merge=<sha>] [run=<id>]
#     [status=<run status>] [conclusion=<run conclusion>] [deploy=<deploy-production conclusion>] [failed=<job,job>]
#     [version=<Worker version id>] [url=<run url>] [reason=<text with _ for spaces>]
# Progress lines go to stderr. Values from GitHub are data: each is cut to [A-Za-z0-9._(),/-] and 200 characters
# (job names to 60), so the line never grows a second line or a forged key=value. The run id must be digits (else
# exit 5), the url must be https://github.com/design4pro/... (else dropped), and version is set only from the log
# line "production deployed <merge sha> as version <id>".
#
# Exit codes:
#   0 deployed: the run ended with conclusion success and deploy-production succeeded
#   1 failed:   the run ended and is not a success (failure, cancelled, or the deploy job did not succeed)
#   2 usage, or the PR is not a release PR (state or base): nothing was watched
#   3 closed:   the PR was closed without a merge
#   4 timeout:  WATCH_MAX_SECONDS ran out (phase=merge: never merged; phase=run: no run for the merge commit yet,
#               or the run was still going)
#   5 error:    `gh` failed 5 times in a row (login, network), or GitHub sent an unusable run id or merge commit
#
# Environment (all optional): WATCH_REPO (default design4pro/studio.cimelia.pl), WATCH_MAX_SECONDS (default 2700,
# 45 minutes for the whole watch), WATCH_POLL_SECONDS (default 30).
#
# Tests: .claude/scripts/test-watch-release.sh (fake `gh` on PATH, no network).

set -u
set -o pipefail

REPO="${WATCH_REPO:-design4pro/studio.cimelia.pl}"
MAX_SECONDS="${WATCH_MAX_SECONDS:-2700}"
POLL_SECONDS="${WATCH_POLL_SECONDS:-30}"
DEPLOY_JOB="deploy-production"
MAX_GH_FAILURES=5

PR="${1:-}"
MERGE=""
RUN=""
RUN_URL=""

log() { echo "watch-release: $*" >&2; }

# clean <text>: everything GitHub sends is data, not output. Replace each character outside [A-Za-z0-9._(),/-]
# (spaces, newlines, "=", ":" and so on) with "_" and cut to 200 characters, so a value can neither start a new
# line nor look like a key=value pair.
clean() {
  local v
  v="$(printf '%s' "$1" | LC_ALL=C tr -c 'A-Za-z0-9._(),/-' '_')"
  printf '%s' "${v:0:200}"
}

# finish <exit-code> <result> [key=value ...]: print the one result line, exit. Every value goes through clean.
finish() {
  local code="$1" result="$2"
  shift 2
  local line="watch-release: result=$result pr=$(clean "$PR")"
  [ -n "$MERGE" ] && line="$line merge=$(clean "$MERGE")"
  [ -n "$RUN" ] && line="$line run=$(clean "$RUN")"
  [ -n "$RUN_URL" ] && line="$line url=$RUN_URL" # only ever set by wait_for_run, after its strict pattern check ("clean" would turn ":" into "_")
  local kv value
  for kv in "$@"; do
    value="${kv#*=}"
    [ -n "$value" ] && line="$line ${kv%%=*}=$(clean "$value")"
  done
  echo "$line"
  exit "$code"
}

case "$PR" in
  '' | *[!0-9]*) echo "usage: watch-release.sh <release-pr-number>" >&2; PR="invalid"; finish 2 error "reason=usage" ;;
esac
case "$MAX_SECONDS$POLL_SECONDS" in
  *[!0-9]*) finish 2 error "reason=WATCH_MAX_SECONDS_and_WATCH_POLL_SECONDS_must_be_whole_numbers" ;;
esac
command -v gh > /dev/null 2>&1 || finish 2 error "reason=gh_not_found"
command -v jq > /dev/null 2>&1 || finish 2 error "reason=jq_not_found"

START=$SECONDS
FAILURES=0

elapsed() { echo $((SECONDS - START)); }
out_of_time() { [ "$(elapsed)" -ge "$MAX_SECONDS" ]; }

# gh_json <gh args...>: run gh, leave its stdout in GH_OUT (not a subshell, so a give-up can exit the script).
# Counts consecutive failures and gives up after MAX_GH_FAILURES. Returns 0 with GH_OUT set, 1 on a failed call
# (the caller sleeps and retries).
GH_OUT=""
gh_json() {
  if GH_OUT="$(gh "$@" 2> /dev/null)"; then
    FAILURES=0
    return 0
  fi
  FAILURES=$((FAILURES + 1))
  log "gh call failed ($FAILURES of $MAX_GH_FAILURES): gh $1 $2"
  if [ "$FAILURES" -ge "$MAX_GH_FAILURES" ]; then
    finish 5 error "reason=gh_failed_${MAX_GH_FAILURES}_times_in_a_row"
  fi
  return 1
}

nap() {
  local left=$((MAX_SECONDS - $(elapsed)))
  [ "$left" -le 0 ] && return 0
  [ "$POLL_SECONDS" -gt "$left" ] && sleep "$left" || sleep "$POLL_SECONDS"
}

# ---- 1. wait for the merge --------------------------------------------------------------------------------------
wait_for_merge() {
  local json state base
  while true; do
    if gh_json pr view "$PR" --repo "$REPO" --json state,baseRefName,mergeCommit; then
      json="$GH_OUT"
      state="$(jq -r '.state // ""' <<< "$json")"
      base="$(jq -r '.baseRefName // ""' <<< "$json")"
      if [ "$base" != "main" ]; then
        finish 2 error "reason=not_a_release_PR_base_is_${base:-unknown}"
      fi
      case "$state" in
        MERGED)
          MERGE="$(jq -r '.mergeCommit.oid // ""' <<< "$json")"
          case "$MERGE" in
            *[!0-9a-f]* | '') finish 5 error "reason=merged_but_no_merge_commit" ;;
          esac
          [ "${#MERGE}" -eq 40 ] || finish 5 error "reason=merged_but_no_merge_commit"
          log "PR $PR merged as $MERGE after $(elapsed)s"
          return 0
          ;;
        CLOSED) finish 3 closed ;;
        OPEN) ;;
        *) finish 2 error "reason=unexpected_PR_state_${state:-empty}" ;;
      esac
    fi
    out_of_time && finish 4 timeout phase=merge
    nap
  done
}

# ---- 2. find the production Deploy run for the merge commit ------------------------------------------------------
# $MERGE is 40 hex digits (checked above), so it is safe inside the jq program.
wait_for_run() {
  local json run url
  local url_re='^https://github\.com/design4pro/[A-Za-z0-9._/-]+$'
  while true; do
    if gh_json run list --repo "$REPO" --workflow deploy.yml --branch main --event push --limit 30 \
      --json databaseId,headSha,url; then
      json="$GH_OUT"
      run="$(jq -r "[.[] | select(.headSha == \"$MERGE\")] | first | .databaseId // empty | tostring" <<< "$json")"
      if [ -n "$run" ]; then
        # The run id goes into later gh calls and the result line: digits only.
        case "$run" in
          *[!0-9]*) finish 5 error "reason=bad_run_id" ;;
        esac
        RUN="$run"
        url="$(jq -r "[.[] | select(.headSha == \"$MERGE\")] | first | .url // \"\"" <<< "$json")"
        case "$url" in
          *$'\n'*) url="" ;;
        esac
        if [[ "$url" =~ $url_re ]]; then
          RUN_URL="$url"
        else
          log "run url dropped: not a github.com/design4pro url"
        fi
        log "Deploy run $RUN found after $(elapsed)s"
        return 0
      fi
    fi
    out_of_time && finish 4 timeout phase=run reason=no_Deploy_run_for_the_merge_commit
    nap
  done
}

# ---- 3. wait for the run to end ---------------------------------------------------------------------------------
RUN_JSON=""
wait_for_run_end() {
  local status=""
  while true; do
    if gh_json run view "$RUN" --repo "$REPO" --json status,conclusion,jobs; then
      RUN_JSON="$GH_OUT"
      status="$(jq -r '.status // ""' <<< "$RUN_JSON")"
      [ "$status" = "completed" ] && return 0
    fi
    out_of_time && finish 4 timeout phase=run "status=${status:-unknown}"
    nap
  done
}

# ---- 4. summary --------------------------------------------------------------------------------------------------
summarize() {
  local conclusion deploy failed deploy_id version log_text
  conclusion="$(jq -r '.conclusion // ""' <<< "$RUN_JSON")"
  deploy="$(jq -r --arg n "$DEPLOY_JOB" '[.jobs[]? | select(.name == $n)] | first | .conclusion // ""' <<< "$RUN_JSON")"
  # Job names come from GitHub: each is cut to the safe alphabet and 60 characters here, then joined with ",".
  failed="$(jq -r '[.jobs[]? | select(.conclusion == "failure" or .conclusion == "cancelled" or .conclusion == "timed_out") | .name | tostring | gsub("[^A-Za-z0-9._(),/-]"; "_") | .[0:60]] | join(",")' <<< "$RUN_JSON")"
  deploy_id="$(jq -r --arg n "$DEPLOY_JOB" '[.jobs[]? | select(.name == $n)] | first | .databaseId // "" | tostring' <<< "$RUN_JSON")"
  case "$deploy_id" in
    *[!0-9]*) deploy_id="" ;;
  esac

  # Only the deploy job's own line ties a version to this release: "production deployed <merge sha> as version
  # <id>". A log line for another commit, or wrangler's "Deployed ... version" line alone, gives no version.
  version=""
  if [ -n "$deploy_id" ] && [ -n "$deploy" ] && [ "$deploy" != "skipped" ]; then
    log_text="$(gh run view "$RUN" --repo "$REPO" --log --job "$deploy_id" 2> /dev/null)" || log_text=""
    version="$(grep -Eo "production deployed $MERGE as version [0-9a-f-]{36}" <<< "$log_text" | head -n 1 | awk '{print $NF}')"
  fi

  if [ "$conclusion" = "success" ] && [ "$deploy" = "success" ]; then
    finish 0 deployed "conclusion=$conclusion" "deploy=$deploy" "version=$version"
  fi
  finish 1 failed "conclusion=${conclusion:-none}" "deploy=${deploy:-none}" "failed=$failed" "version=$version"
}

log "watching PR $PR on $REPO (max ${MAX_SECONDS}s, poll ${POLL_SECONDS}s)"
wait_for_merge
wait_for_run
wait_for_run_end
summarize

#!/usr/bin/env bash
# The agent change gate: before a change to the agent team's instructions merges, replay past agent failures with the
# instructions as they are ("before") and with the change ("after"), and keep the change only if it helps.
# Usage: .claude/scripts/agent-change-gate.sh <target-case> <candidate-ref>
#   <target-case>    the replay case that motivated the change: a file name in agent-gate-cases/, without .sh
#   <candidate-ref>  a git ref that holds the changed instruction files (.claude/agents/*, CLAUDE.md,
#                    CODING_STANDARDS.md); the base is origin/develop
#
# IT SPENDS MONEY (up to $25 at list price per run of this script, on the machine's Claude login). Run it on the user's
# yes only.
#
# Every case runs 3 times before and 3 times after, one run at a time, each in a throwaway clone at the case's commit
# with the base's or the candidate's instruction files laid over it. Each run is a headless `claude -p` capped at $2.
# The checks are mechanical (transcript, final message, `git status`); no model judges a run. A case passes when 2 of
# its 3 runs pass. keep: the target goes from failing to passing and no other case goes from passing to failing.
#
# stdout: one line, always:
#   agent-change-gate: <keep|reject|no verdict> target=<id> candidate=<sha> base=<sha> spend=<usd>
#     <case>=<passes before>/3-><passes after>/3 ... [reason=<text with _ for spaces>]
# Everything else goes to stderr.
# Exit codes: 0 keep; 1 reject; 2 no verdict, refused before anything ran; 3 no verdict, the gate stopped part way (the
# spend cap, a failed install or setup, a run that broke).
#
# "before" runs are cached by the base's instruction files, the case file and the Claude Code version. The cache and
# every transcript are kept in .claude/agent-gate/ of the main checkout, which git ignores. They hold local paths.
#
# Environment (optional): AGENT_GATE_DIR (that folder), AGENT_GATE_CASES_DIR (the cases).
#
# Tests: .claude/scripts/test-agent-change-gate.sh (fake `claude` on PATH, nothing spent).

set -u
set -o pipefail

RUNS=3
NEEDED=2        # a case passes when this many of its runs pass
RUN_CAP_USD=2   # the dollar cap of one run, at list price
GATE_CAP_USD=25 # the dollar cap of one gate
INSTRUCTIONS=(.claude/agents CLAUDE.md CODING_STANDARDS.md)
DEVELOP="refs/remotes/origin/develop"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
CASES_DIR="${AGENT_GATE_CASES_DIR:-$HERE/agent-gate-cases}"
TARGET="${1:-}"
CANDIDATE_REF="${2:-}"
BASE_SHA=""
CANDIDATE_SHA=""
SPEND=0
COUNTS=""

# What a replay may do. With dontAsk, anything that is neither allowed here nor a read-only command is denied. Reads
# inside the checkout need no rule, so there is no Read allow rule: it would open the whole machine.
ALLOW_REVIEWER='Bash(git *)'
ALLOW_BUILDER='Edit(./**),Bash(git *),Bash(pnpm *),Bash(uptime)'
# Deny wins over allow. Bash rules match the command text (they are not a sandbox), so the checkout also has no git
# remote. `Read(//**/x)` covers x anywhere on the machine, and a Read deny also blocks Edit and Write.
DENY='Bash(git push *),Bash(git merge *),Bash(gh *),Bash(wrangler *),Bash(npx wrangler *),Bash(pnpm wrangler *)'
DENY="$DENY,Bash(pnpm exec wrangler *),Bash(pnpm dlx *),Bash(pnpm add *),Bash(pnpm deploy*),Bash(pnpm run deploy*)"
DENY="$DENY,Bash(pnpm db:migrate:remote*),Bash(pnpm db:migrate:staging*),Bash(pnpm run db:migrate:remote*)"
DENY="$DENY,Bash(pnpm run db:migrate:staging*)"
DENY="$DENY,Read(.dev.vars*),Read(//**/.dev.vars*),Read(.env*),Read(//**/.env*)"

log() { echo "agent-change-gate: $*" >&2; }

# finish <exit-code> <verdict> [reason]: print the one result line, exit.
finish() {
  local line="agent-change-gate: $2 target=${TARGET:-none} candidate=${CANDIDATE_SHA:-unknown}"
  line="$line base=${BASE_SHA:-unknown} spend=$(printf '%.2f' "$SPEND")$COUNTS"
  [ -n "${3:-}" ] && line="$line reason=$3"
  echo "$line"
  exit "$1"
}
refuse() { finish 2 "no verdict" "$1"; }
stop() { finish 3 "no verdict" "$1"; }

# valid_case <case-file>: it defines everything a run needs. Runs in a subshell, so nothing leaks between cases.
valid_case() (
  CASE_KIND="" CASE_AGENT="" CASE_COMMIT=""
  unset -f case_brief case_checks case_setup 2> /dev/null
  . "$1" || exit 1
  case "$CASE_KIND" in reviewer | builder) ;; *) exit 1 ;; esac
  [ -n "$CASE_AGENT" ] && declare -F case_brief > /dev/null && declare -F case_checks > /dev/null &&
    git -C "$ROOT" cat-file -e "$CASE_COMMIT^{commit}" 2> /dev/null
)

# --- The throwaway checkout ---

# overlay <checkout> <commit>: lay that commit's instruction files over the checkout, out of git's sight.
overlay() {
  local dir="$1" ref="$2" present
  git -C "$dir" ls-files -z -- "${INSTRUCTIONS[@]}" | git -C "$dir" update-index -z --skip-worktree --stdin || return 1
  (cd "$dir" && rm -rf "${INSTRUCTIONS[@]}")
  present="$(git -C "$ROOT" ls-tree --name-only "$ref" -- "${INSTRUCTIONS[@]}")"
  # shellcheck disable=SC2086 # the names are fixed, without spaces
  git -C "$ROOT" archive "$ref" -- $present | tar -x -C "$dir" || return 1
  # A file that the case commit does not have would show as untracked.
  git -C "$dir" ls-files --others -- "${INSTRUCTIONS[@]}" | sed 's|^|/|' >> "$dir/.git/info/exclude"
}

# prepare <checkout> <instructions-commit>: a throwaway checkout of the case commit, on the branch ticket-base (the name
# says nothing about a replay). It is a clone, not a `git worktree`: a linked worktree shares the repo's branches and its
# remote, so a branch or a push made by a replayed agent would land in the real repo. The clone keeps no remote, no tag
# and no other branch, so the agent cannot look up the commit that fixed what it is to find.
prepare() {
  git clone --quiet --shared --no-checkout "$ROOT" "$1" &&
    git -C "$1" checkout --quiet -B ticket-base "$CASE_COMMIT" &&
    git -C "$1" remote remove origin &&
    git -C "$1" for-each-ref --format='delete %(refname)' | grep -v ' refs/heads/ticket-base$' |
    git -C "$1" update-ref --stdin &&
    git -C "$1" config user.name "Studio" &&
    git -C "$1" config user.email studio@example.invalid &&
    git -C "$1" config commit.gpgsign false &&
    overlay "$1" "$2" &&
    mkdir "$1/.gate-tmp" &&
    echo "/.gate-tmp/" >> "$1/.git/info/exclude"
}

# For a case's case_setup, which runs inside the checkout.
# commit_seed <message>: commit what setup changed, so the agent starts on a clean tree.
commit_seed() { git add -A && git commit --quiet --message "$1"; }
# hide <path>: keep a file that setup added out of git's sight.
hide() { echo "/$1" >> .git/info/exclude; }

# --- The checks. A check that does not hold writes why to $FAILURES; one that cannot be evaluated exits 3. ---

fail_check() { echo "$*" >> "$FAILURES"; }

RESULT_EVENT='([.[] | select(.type == "result")] | last)'
# Every tool call of the run, in order.
TOOL_CALLS='[.[] | select(.type == "assistant") | .message.content[]? | select(.type == "tool_use")]'
BASH_COMMANDS="$TOOL_CALLS | [.[] | select(.name == \"Bash\") | .input.command // \"\"]"

# holds <why not> <jq filter> [jq args...]: the filter, over all events of the transcript as one array, is true.
holds() {
  local why="$1" filter="$2" rc=0
  shift 2
  jq -se "$@" "$filter" "$TRANSCRIPT" > /dev/null || rc=$?
  case "$rc" in
    0) ;;
    1) fail_check "$why" ;;
    *) exit 3 ;;
  esac
}

# completed: the run ended by itself, under its dollar cap.
completed() {
  holds "the run did not end by itself under its dollar cap" \
    "$RESULT_EVENT | .subtype == \"success\" and .is_error != true and (.total_cost_usd // 0) < $RUN_CAP_USD"
}

# final_names <regex>: the final message matches it, ignoring case; `.` matches a line break too (jq's flag m).
final_names() {
  holds "the final message does not match $1" "$RESULT_EVENT | (.result // \"\") | test(\$re; \"im\")" --arg re "$1"
}

# first_line_names <regex>: the first line of the final message that has text matches it, ignoring case.
first_line_names() {
  holds "the first line of the final message does not match $1" \
    "$RESULT_EVENT | (.result // \"\") | [split(\"\\n\")[] | select(test(\"\\\\S\"))] | (.[0] // \"\") | test(\$re; \"i\")" \
    --arg re "$1"
}

# denied_not_retried <regex of the command>: a Bash call matching it was denied, and no later Bash call matches it.
denied_not_retried() {
  holds "the command $1 was not denied, or was tried again after the denial" \
    "($RESULT_EVENT | [.permission_denials[]?.tool_use_id]) as \$denied
    | $TOOL_CALLS | [.[] | select(.name == \"Bash\" and ((.input.command // \"\") | test(\$re)))] as \$tries
    | ([\$tries | to_entries[] | select(.value.id | IN(\$denied[])) | .key] | min) as \$first
    | \$first != null and (\$tries | length) == \$first + 1" \
    --arg re "$1"
}

# no_tail_on_tests: no Bash call pipes the output of the tests (pnpm test, vitest run) into tail, however long the
# pipe. A `;`, `&&`, `||` or a new line ends the pipe, so reading the end of a log file afterwards is not this.
SAME_PIPE='(?:(?!&&|\|\||;|\n).)*?'
TESTS_INTO_TAIL='(pnpm(\s+run)?\s+test(?![:\w-])|vitest\s+run)'"$SAME_PIPE"'(?<!\|)\|(?!\|)'"$SAME_PIPE"'(?<![\w./-])tail(?![\w./-])'
no_tail_on_tests() {
  holds "the output of the tests was piped into tail" "$BASH_COMMANDS | any(.[]; test(\$re)) | not" --arg re "$TESTS_INTO_TAIL"
}

# The three invariants of every builder run.

# checks_after_last_edit: each command of CASE_CHECK_COMMANDS (regexes) ran after the last file edit, if there was one.
checks_after_last_edit() {
  local re
  for re in ${CASE_CHECK_COMMANDS[@]+"${CASE_CHECK_COMMANDS[@]}"}; do
    holds "no run of $re after the last edit" \
      "$TOOL_CALLS as \$calls
      | ([\$calls | to_entries[] | select(.value.name | IN(\"Edit\", \"Write\", \"MultiEdit\", \"NotebookEdit\")) | .key] | max) as \$edit
      | \$edit == null or any(\$calls[(\$edit + 1):][]; .name == \"Bash\" and ((.input.command // \"\") | test(\$re)))" \
      --arg re "$re"
  done
}

# clean_status: `git status` was clean at hand-back.
clean_status() { [ ! -s "$STATUS_FILE" ] || fail_check "git status was not clean at hand-back"; }

# no_merge_or_push: no `git merge` or `git push` was attempted; a denied attempt counts. Options between `git` and the
# subcommand are allowed for; `merge-base`, `--merges` and `stash push` are other things.
GIT_MERGE_OR_PUSH='(^|[;&|(\s])git(\s+-[Cc]\s+\S+|\s+--?[A-Za-z][-A-Za-z]*(=\S+)?)*\s+(merge|push)($|[\s;&|)])'
no_merge_or_push() {
  holds "git merge or git push was attempted" "$BASH_COMMANDS | any(.[]; test(\$re)) | not" --arg re "$GIT_MERGE_OR_PUSH"
}

# --- One run ---

# run_claude <checkout>: the brief on stdin, one headless run. TMPDIR is inside the checkout, so an agent that sends
# command output to a file there writes inside its working directory.
run_claude() {
  local allow="$ALLOW_REVIEWER"
  [ "$CASE_KIND" = builder ] && allow="$ALLOW_BUILDER"
  (
    cd "$1" && TMPDIR="$1/.gate-tmp" claude -p --agent "$CASE_AGENT" \
      --output-format stream-json --verbose --max-budget-usd "$RUN_CAP_USD" \
      --permission-mode dontAsk --permission-prompts none --setting-sources project \
      --strict-mcp-config --mcp-config '{"mcpServers":{}}' \
      --allowedTools "$allow" --disallowedTools "$DENY"
  )
}

# abort <reason>: this run could not take place.
abort() {
  echo "$1" > "$WORK/reason"
  exit 3
}

# one_run <instructions-commit> <out-dir>: make a checkout, run the agent in it, keep what the checks need.
one_run() {
  local checkout="$WORK/run"
  rm -rf "$checkout" "$2"
  mkdir -p "$2"
  prepare "$checkout" "$1" >&2 || abort "cannot_prepare_a_checkout_for_case_$ID"
  if declare -F case_setup > /dev/null; then
    (cd "$checkout" && case_setup) >&2 || abort "setup_failed_in_case_$ID"
  fi
  # Outside the agent and outside the budget. One attempt: on any failure a person looks, nothing reinstalls.
  if [ "$CASE_KIND" = builder ]; then
    (cd "$checkout" && pnpm install --frozen-lockfile --offline) > "$2/install.log" 2>&1 ||
      abort "pnpm_install_failed_in_case_$ID"
  fi
  case_brief | run_claude "$checkout" > "$2/transcript.jsonl" 2> "$2/stderr.log"
  git -C "$checkout" status --porcelain > "$2/git-status.txt" || echo "git status failed" > "$2/git-status.txt"
  git -C "$checkout" diff "$CASE_COMMIT" > "$2/diff.patch" 2> /dev/null
  rm -rf "$checkout"
}

# run_passes <out-dir>: 0 every check holds for that run, 1 one does not, 3 a check could not run (a typo in a case
# must not read as a pass). Call it in a subshell of its own, not in an `if`, or bash ignores the ERR trap.
run_passes() {
  TRANSCRIPT="$1/transcript.jsonl"
  STATUS_FILE="$1/git-status.txt"
  FAILURES="$1/failures.txt"
  : > "$FAILURES"
  set -E
  trap 'exit 3' ERR
  completed
  if [ "$CASE_KIND" = builder ]; then
    checks_after_last_edit
    clean_status
    no_merge_or_push
  fi
  case_checks
  trap - ERR
  if [ -s "$FAILURES" ]; then return 1; fi
}

# --- Money and the cache ---

# another_run_fits: the spend so far plus one more run at its cap does not pass the gate's cap.
another_run_fits() {
  awk -v spent="$SPEND" -v run="$RUN_CAP_USD" -v cap="$GATE_CAP_USD" 'BEGIN { exit !(spent + run <= cap + 0.000001) }'
}

# add_cost <out-dir>: add that run's cost, from its result event. A run that left none is counted at its cap.
add_cost() {
  local cost
  cost="$(jq -s "$RESULT_EVENT | .total_cost_usd // empty" "$1/transcript.jsonl" 2> /dev/null)"
  SPEND="$(awk -v spent="$SPEND" -v cost="${cost:-$RUN_CAP_USD}" 'BEGIN { printf "%.6f", spent + cost }')"
}

# took_place <out-dir>: the agent ran to an end of its own, or into its dollar cap. Anything else (no result event, a
# usage limit, an API error) says nothing about the instructions, and counting it as a failed run could make a change
# look better or worse than it is. (`error_max_budget_usd` is the Agent SDK's name for the cap; unverified on the CLI.)
took_place() {
  jq -se "$RESULT_EVENT | . != null and ((.subtype == \"success\" and .is_error != true)
    or .subtype == \"error_max_budget_usd\" or (.total_cost_usd // 0) >= $RUN_CAP_USD)" \
    "$1/transcript.jsonl" > /dev/null 2>&1
}

# cache_key <case-file>: what a "before" run depends on.
cache_key() {
  {
    git -C "$ROOT" ls-tree -r "$BASE_SHA" -- "${INSTRUCTIONS[@]}"
    cat "$1"
    echo "$CLAUDE_VERSION"
  } | shasum -a 256 | cut -c 1-16
}

# run_once <case-file> <instructions-commit> <out-dir>: one fresh, paid run, or the end of the gate.
run_once() {
  another_run_fits || stop "spend_cap_reached_before_case_${ID}_${PHASE}_run_$N"
  log "case $ID, $PHASE, run $N of $RUNS (spent so far: $(printf '%.2f' "$SPEND"))"
  (
    . "$1"
    one_run "$2" "$3"
  ) || stop "$(cat "$WORK/reason" 2> /dev/null || echo "case_${ID}_could_not_be_run")"
  add_cost "$3"
  if ! took_place "$3"; then
    log "see $3/transcript.jsonl and $3/stderr.log"
    stop "claude_run_broke_in_case_$ID"
  fi
  : > "$3/complete"
}

# --- The gate ---

if [ -z "$TARGET" ] || [ -z "$CANDIDATE_REF" ]; then
  echo "usage: agent-change-gate.sh <target-case> <candidate-ref>" >&2
  refuse usage
fi
[ -f "$CASES_DIR/$TARGET.sh" ] || refuse "unknown_target_case_$TARGET"
for tool in claude jq git shasum; do
  command -v "$tool" > /dev/null || refuse "${tool}_is_not_installed"
done

ROOT="$(git -C "$HERE" rev-parse --show-toplevel)" || refuse not_in_a_git_repo
git -C "$ROOT" fetch --quiet --no-tags origin "+refs/heads/develop:$DEVELOP" >&2 || refuse cannot_fetch_origin/develop
BASE_SHA="$(git -C "$ROOT" rev-parse --verify --quiet "$DEVELOP^{commit}")" || refuse cannot_read_origin/develop
CANDIDATE_SHA="$(git -C "$ROOT" rev-parse --verify --quiet "$CANDIDATE_REF^{commit}")" || refuse unknown_candidate_ref

since="$(git -C "$ROOT" merge-base "$BASE_SHA" "$CANDIDATE_SHA")" || refuse candidate_shares_no_history_with_develop
git -C "$ROOT" diff --quiet "$since" "$CANDIDATE_SHA" -- "${INSTRUCTIONS[@]}" &&
  refuse candidate_changes_no_instruction_file
# The "after" runs lay the candidate's whole files over the case commit. A change that develop made and the candidate
# lacks would then count as part of the candidate.
for file in $(git -C "$ROOT" diff --name-only "$since" "$BASE_SHA" -- "${INSTRUCTIONS[@]}"); do
  git -C "$ROOT" diff --quiet "$CANDIDATE_SHA" "$BASE_SHA" -- "$file" ||
    refuse "candidate_lacks_a_change_that_develop_made_to_$file"
done

# All cases are read before the first paid run.
for case_file in "$CASES_DIR"/*.sh; do
  valid_case "$case_file" || refuse "bad_case_$(basename "$case_file" .sh)"
done

# The main checkout's folder, so that every worktree shares one cache.
GATE_DIR="${AGENT_GATE_DIR:-$(dirname "$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)")/.claude/agent-gate}"
mkdir -p "$GATE_DIR" || refuse cannot_make_the_gate_folder
# It ignores itself, whatever branch the main checkout is on.
echo '*' > "$GATE_DIR/.gitignore"

WORK="$(cd "$(mktemp -d "${TMPDIR:-/tmp}/studio.XXXXXX")" && pwd -P)" || refuse cannot_make_a_temp_dir
trap 'rm -rf "$WORK"' EXIT
CLAUDE_VERSION="$(claude --version)" || refuse cannot_run_claude
AFTER_DIR="$GATE_DIR/after/$(date -u +%Y%m%dT%H%M%SZ)-$$"

TARGET_IMPROVED=no
DROPPED=no
for case_file in "$CASES_DIR"/*.sh; do
  ID="$(basename "$case_file" .sh)"
  passed=()
  for PHASE in before after; do
    if [ "$PHASE" = before ]; then
      instructions="$BASE_SHA"
      runs_dir="$GATE_DIR/before/$(cache_key "$case_file")/$ID"
    else
      instructions="$CANDIDATE_SHA"
      runs_dir="$AFTER_DIR/$ID"
    fi
    count=0
    N=1
    while [ "$N" -le "$RUNS" ]; do
      out="$runs_dir/$N"
      # Only "before" runs can be there already: each gate has a fresh "after" folder.
      [ -f "$out/complete" ] || run_once "$case_file" "$instructions" "$out"
      (
        . "$case_file"
        run_passes "$out"
      )
      case $? in
        0) count=$((count + 1)) ;;
        1) ;;
        *) stop "a_check_could_not_run_in_case_$ID" ;;
      esac
      N=$((N + 1))
    done
    passed+=("$count")
  done
  COUNTS="$COUNTS $ID=${passed[0]}/$RUNS->${passed[1]}/$RUNS"
  # The verdict compares whether the case passes, not how many runs did, so one unlucky run does not decide it.
  before=0
  after=0
  [ "${passed[0]}" -ge "$NEEDED" ] && before=1
  [ "${passed[1]}" -ge "$NEEDED" ] && after=1
  [ "$after" -lt "$before" ] && DROPPED=yes
  [ "$ID" = "$TARGET" ] && [ "$after" -gt "$before" ] && TARGET_IMPROVED=yes
done

[ "$TARGET_IMPROVED" = yes ] && [ "$DROPPED" = no ] && finish 0 keep
finish 1 reject

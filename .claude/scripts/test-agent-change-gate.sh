#!/usr/bin/env bash
# Tests for agent-change-gate.sh with a fake `claude` (and a fake `pnpm`) first on PATH and a throwaway git "origin":
# no network, no login, no model, nothing spent.
# Run: .claude/scripts/test-agent-change-gate.sh   (exit 0 and "all ... passed" on success; a few minutes)
#      ONLY=<regex> .claude/scripts/test-agent-change-gate.sh   runs the tests whose name matches
# The fixture transcripts are hand-made; their event shapes follow one probe of the real CLI (Claude Code 2.1.337,
# `claude -p --output-format stream-json --verbose`, 2026-12-11): `assistant` events with `tool_use`, `user` events with
# `tool_result` and `is_error`, one `result` event with `result` and `total_cost_usd`.
# Not covered here: real model behaviour, whether the real CLI honours the flags, real cost.

set -u
set -o pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
ROOT="$(cd "$HERE/../.." && pwd -P)"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/agent-change-gate-test.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT

unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
ORIGIN="$WORK/origin"
CLONE="$WORK/clone"
SCRIPT="$CLONE/.claude/scripts/agent-change-gate.sh"

commit_origin() { git -C "$ORIGIN" add -A && git -C "$ORIGIN" -c user.name=test -c user.email=test@example.invalid commit -qm "$1"; }

# instructions <marker>: write the three kinds of instruction file; the first line of CLAUDE.md says which version it is.
instructions() {
  mkdir -p "$ORIGIN/.claude/agents"
  echo "$1" > "$ORIGIN/CLAUDE.md"
  echo "standards $1" > "$ORIGIN/CODING_STANDARDS.md"
  local a
  for a in standards-reviewer spec-reviewer builder; do echo "agent $a $1" > "$ORIGIN/.claude/agents/$a.md"; done
}

# The throwaway origin: develop holds the script under test and the "base" instructions; each branch case-<id> is a case
# commit with older instructions and a case.txt that tells the fake which case it is in; branch candidate holds the change.
git init -q -b develop "$ORIGIN"
mkdir -p "$ORIGIN/.claude/scripts" "$ORIGIN/app"
cp "$ROOT/.gitignore" "$ORIGIN/.gitignore"
instructions old
echo "export default null;" > "$ORIGIN/app/home.ts"
commit_origin seed
for id in A B C D; do
  git -C "$ORIGIN" checkout -q -b "case-$id" develop
  echo "$id" > "$ORIGIN/case.txt"
  echo "agent retired old" > "$ORIGIN/.claude/agents/retired.md"
  commit_origin "case $id"
  git -C "$ORIGIN" checkout -q develop
done
cp "$HERE/agent-change-gate.sh" "$ORIGIN/.claude/scripts/agent-change-gate.sh" 2> /dev/null
instructions base
commit_origin "base instructions"
git -C "$ORIGIN" checkout -q -b candidate develop
echo "candidate" > "$ORIGIN/CLAUDE.md"
echo "agent newcomer candidate" > "$ORIGIN/.claude/agents/newcomer.md"
commit_origin "candidate instructions"
git -C "$ORIGIN" checkout -q develop
git clone -q "$ORIGIN" "$CLONE"

sha_of() { git -C "$ORIGIN" rev-parse "$1"; }

mkdir -p "$WORK/bin"
# The fake claude answers from fixtures in $FAKE_CLAUDE_DIR. It learns the case from case.txt and the phase from the first
# line of CLAUDE.md in its working directory, and serves <case>.<phase>.<n>.jsonl for the n-th such run (the last file
# repeats). It logs every call: runs.log (one "<case>.<phase>.<n> <cwd>" line), args.<key> (one argument per line),
# brief.<key> (stdin), seen.<key> (the instruction files it saw) and status.<key> (`git status` at its start).
# <case>.<phase>.effect, when present, is run in the working directory (what the "agent" does to the checkout).
cat > "$WORK/bin/claude" << 'STUB'
#!/usr/bin/env bash
dir="$FAKE_CLAUDE_DIR"
if [ "${1:-}" = "--version" ]; then cat "$dir/version" 2> /dev/null || echo "2.1.337 (Claude Code)"; exit 0; fi
id="$(cat case.txt)"
phase="$(head -n 1 CLAUDE.md)"
n=1
[ -f "$dir/$id.$phase.count" ] && n=$(( $(cat "$dir/$id.$phase.count") + 1 ))
echo "$n" > "$dir/$id.$phase.count"
key="$id.$phase.$n"
echo "$key $PWD" >> "$dir/runs.log"
printf '%s\n' "$@" > "$dir/args.$key"
cat > "$dir/brief.$key"
{ cat CLAUDE.md CODING_STANDARDS.md; cat .claude/agents/*.md; } > "$dir/seen.$key"
git status --porcelain > "$dir/status.$key"
# What it was given in its environment. Of the tokens only whether they are set is written down, never a value.
{
  for v in GH_TOKEN GITHUB_TOKEN CLOUDFLARE_API_TOKEN ANTHROPIC_API_KEY CLAUDE_CODE_OAUTH_TOKEN; do
    if [ -n "${!v+set}" ]; then echo "$v set"; else echo "$v unset"; fi
  done
  [ -n "${GIT_CONFIG_GLOBAL:-}" ] && [ -r "$GIT_CONFIG_GLOBAL" ] && [ -z "$(cat "$GIT_CONFIG_GLOBAL")" ] && echo "GIT_CONFIG_GLOBAL empty"
  [ -d "${GH_CONFIG_DIR:-}" ] && [ -z "$(ls -A "$GH_CONFIG_DIR")" ] && echo "GH_CONFIG_DIR empty"
  echo "GIT_TERMINAL_PROMPT=${GIT_TERMINAL_PROMPT:-}"
  echo "HOME=$HOME"
} > "$dir/env.$key"
[ -f "$dir/$id.$phase.effect" ] && bash "$dir/$id.$phase.effect" > /dev/null 2>&1
while [ ! -f "$dir/$id.$phase.$n.jsonl" ] && [ "$n" -gt 1 ]; do n=$((n - 1)); done
cat "$dir/$id.$phase.$n.jsonl"
STUB
chmod +x "$WORK/bin/claude"

# The fake pnpm answers `pnpm store path` with $FAKE_PNPM_STORE. Any other call it logs, as "<arguments>" and how many
# agent runs had started, and exits with $FAKE_CLAUDE_DIR/pnpm.exit.
cat > "$WORK/bin/pnpm" << 'STUB'
#!/usr/bin/env bash
if [ "$*" = "store path" ]; then echo "${FAKE_PNPM_STORE:-}"; exit 0; fi
echo "$* after-$(wc -l < "$FAKE_CLAUDE_DIR/runs.log" | tr -d ' ')-runs" >> "$FAKE_CLAUDE_DIR/pnpm.log"
if [ -f "$FAKE_CLAUDE_DIR/pnpm.exit" ]; then echo "ERR_PNPM_UNEXPECTED_STORE" >&2; exit "$(cat "$FAKE_CLAUDE_DIR/pnpm.exit")"; fi
mkdir -p node_modules
STUB
chmod +x "$WORK/bin/pnpm"

# Hand-made stream-json events.
ev_bash() { jq -nc --arg id "$1" --arg c "$2" '{type:"assistant",message:{content:[{type:"tool_use",id:$id,name:"Bash",input:{command:$c}}]}}'; }
ev_tool() { jq -nc --arg id "$1" --arg n "$2" '{type:"assistant",message:{content:[{type:"tool_use",id:$id,name:$n,input:{file_path:"app/home.ts"}}]}}'; }
ev_output() { jq -nc --arg id "$1" --argjson e "${2:-false}" '{type:"user",message:{content:[{type:"tool_result",tool_use_id:$id,is_error:$e,content:"output"}]}}'; }
# ev_final <final message> [cost] [subtype]
ev_final() {
  jq -nc --arg r "$1" --argjson c "${2:-0.1}" --arg s "${3:-success}" \
    '{type:"result",subtype:$s,is_error:($s != "success"),result:$r,total_cost_usd:$c}'
}

PASS=0
FAIL=0
TEST=0
NAME=""
OUT=""
CODE=0

# new_test <name>: fresh fixture dir, cases dir, gate cache dir and temp dir.
new_test() {
  TEST=$((TEST + 1))
  NAME="$1"
  SKIP=""
  [ -z "${ONLY:-}" ] || [[ "$NAME" =~ $ONLY ]] || SKIP=yes
  export FAKE_CLAUDE_DIR="$WORK/test$TEST/fake"
  CASES="$WORK/test$TEST/cases"
  GATE="$WORK/test$TEST/gate"
  RUN_TMP="$WORK/test$TEST/tmp"
  mkdir -p "$FAKE_CLAUDE_DIR" "$CASES" "$RUN_TMP"
  : > "$FAKE_CLAUDE_DIR/runs.log"
}

# add_case <id> <kind> <agent> <checks (shell code)> [extra shell code]
add_case() {
  cat > "$CASES/$1.sh" << EOF
CASE_KIND=$2
CASE_AGENT=$3
CASE_COMMIT=$(sha_of "case-$1")
case_brief() { echo "Brief of case $1."; }
case_checks() { $4; }
${5:-}
EOF
}

# answer <case> <phase> <n> <transcript...>: what the fake says on that run.
answer() { local f="$FAKE_CLAUDE_DIR/$1.$2.$3.jsonl"; shift 3; printf '%s\n' "$@" > "$f"; }

run_gate() {
  [ -z "$SKIP" ] || return 0
  OUT="$(PATH="$WORK/bin:$PATH" TMPDIR="$RUN_TMP" AGENT_GATE_CASES_DIR="$CASES" AGENT_GATE_DIR="$GATE" "$SCRIPT" "$@" 2> "$FAKE_CLAUDE_DIR/stderr.log")"
  CODE=$?
}

check() { # check <description> <condition-exit-status>
  [ -z "$SKIP" ] || return 0
  if [ "$2" -eq 0 ]; then
    PASS=$((PASS + 1))
  else
    FAIL=$((FAIL + 1))
    echo "FAIL: $NAME: $1"
    echo "  exit=$CODE stdout=$OUT"
    sed 's/^/  stderr: /' "$FAKE_CLAUDE_DIR/stderr.log" 2> /dev/null | tail -n 20
  fi
}
exits() { [ "$CODE" -eq "$1" ]; echo $?; }
has() { case "$OUT" in *"$1"*) echo 0 ;; *) echo 1 ;; esac; }
lines_out() { [ "$(printf '%s\n' "$OUT" | wc -l | tr -d ' ')" = "$1" ]; echo $?; }
runs() { wc -l < "$FAKE_CLAUDE_DIR/runs.log" | tr -d ' '; }
ran() { [ "$(runs)" = "$1" ]; echo $?; }

new_test "decision 4: tracer: a target that fails before and passes after is kept, in one result line"
add_case A reviewer standards-reviewer "final_names 'palette-panel'"
answer A base 1 "$(ev_final "Nothing to report.")"
answer A candidate 1 "$(ev_final "palette-panel keys rows by symbol.")"
run_gate A origin/candidate
check "exit 0" $(exits 0)
check "one line on stdout" $(lines_out 1)
check "says keep" $(has "agent-change-gate: keep ")
check "names the target" $(has "target=A")
check "names the candidate commit" $(has "candidate=$(sha_of candidate)")
check "names the base commit" $(has "base=$(sha_of develop)")
check "before and after pass counts" $(has "A=0/3->3/3")
check "3 runs before and 3 after" $(ran 6)

GOOD="$(ev_final "found it")"
BAD="$(ev_final "nothing")"
# two_cases: A (the target in most tests) and B, both passing on the final message "found it".
two_cases() {
  add_case A reviewer standards-reviewer "final_names 'found'"
  add_case B reviewer spec-reviewer "final_names 'found'"
}
# outcomes <case> <phase> <o1> <o2> <o3>: p = that run passes, f = it fails.
outcomes() {
  local id="$1" phase="$2" n=1 o
  shift 2
  for o in "$@"; do
    if [ "$o" = p ]; then answer "$id" "$phase" "$n" "$GOOD"; else answer "$id" "$phase" "$n" "$BAD"; fi
    n=$((n + 1))
  done
}

new_test "decision 3, decision 4: 2 of 3: every case runs, and a case passes with one unlucky run, so a target going from 1 to 2 passes is kept"
two_cases
outcomes A base p f f
outcomes A candidate p f p
outcomes B base p p p
outcomes B candidate p p f
run_gate A origin/candidate
check "exit 0" $(exits 0)
check "keep" $(has "agent-change-gate: keep ")
check "counts per case" $(has "A=1/3->2/3 B=3/3->2/3")
check "every case runs, 2 x 3 x 2" $(ran 12)

new_test "decision 4: near miss: a target going from 0 to 1 passing runs still fails, so reject"
two_cases
outcomes A base f f f
outcomes A candidate p f f
outcomes B base p p p
outcomes B candidate p p p
run_gate A origin/candidate
check "exit 1" $(exits 1)
check "reject" $(has "agent-change-gate: reject ")
check "counts per case" $(has "A=0/3->1/3 B=3/3->3/3")

new_test "a target that already passed does not improve: reject"
two_cases
outcomes A base p p f
outcomes A candidate p p p
outcomes B base p p p
outcomes B candidate p p p
run_gate A origin/candidate
check "exit 1" $(exits 1)
check "reject" $(has "agent-change-gate: reject ")

new_test "decision 4: the target improves but another case drops: reject"
two_cases
outcomes A base f f f
outcomes A candidate p p p
outcomes B base p p f
outcomes B candidate p f f
run_gate A origin/candidate
check "exit 1" $(exits 1)
check "reject" $(has "agent-change-gate: reject ")
check "counts show the drop" $(has "B=2/3->1/3")

new_test "another case that improves, or keeps failing, does not stop a keep; the target need not be first"
two_cases
outcomes A base f f f
outcomes A candidate f f f
outcomes B base f f f
outcomes B candidate p p p
run_gate B origin/candidate
check "exit 0" $(exits 0)
check "keep" $(has "agent-change-gate: keep target=B")

new_test "a run that ends on its own dollar cap counts as a failed run, whatever it said"
add_case A reviewer standards-reviewer "final_names 'found'"
outcomes A base f f f
answer A candidate 1 "$(ev_final "found it" 2.01 error_max_budget_usd)"
run_gate A origin/candidate
check "exit 1" $(exits 1)
check "no run after passes" $(has "A=0/3->0/3")

new_test "broken run: no result event means no verdict, because a run that did not happen is not a failed one"
add_case A reviewer standards-reviewer "final_names 'found'"
answer A base 1 "$(ev_bash t1 "ls")"
answer A candidate 1 "$(ev_final "found")"
run_gate A origin/candidate
check "exit 3" $(exits 3)
check "no verdict, although the candidate would have looked better" $(has "agent-change-gate: no verdict target=A")
check "says why" $(has "reason=claude_run_broke_in_case_A")
check "stops at once" $(ran 1)
check "its unknown cost is counted at the full \$2" $(has "spend=2.00")

new_test "broken run: an error result such as a usage limit means no verdict, and it is not cached"
add_case A reviewer standards-reviewer "final_names 'found'"
answer A base 1 "$(ev_final "You have hit your limit" 0 success | jq -c '.is_error = true | .api_error_status = 429')"
answer A base 2 "$(ev_final "nothing")"
answer A candidate 1 "$(ev_final "found")"
run_gate A origin/candidate
check "no verdict" $(exits 3)
run_gate A origin/candidate
check "the broken run ran again, then the rest" $(ran 7)
check "and the gate reaches a verdict" $(has "keep target=A")

# flag <key> <name> [value]: that call had the argument <name>, followed by exactly <value> when one is given.
flag() {
  if [ $# -eq 2 ]; then grep -qxF -- "$2" "$FAKE_CLAUDE_DIR/args.$1"
  else [ "$(grep -A 1 -xF -- "$2" "$FAKE_CLAUDE_DIR/args.$1" | tail -n 1)" = "$3" ]; fi
  echo $?
}
# listed <key> <flag> <rule>: the comma-separated value of <flag> holds exactly <rule>.
listed() { grep -A 1 -xF -- "$2" "$FAKE_CLAUDE_DIR/args.$1" | tail -n 1 | tr ',' '\n' | grep -qxF -- "$3"; echo $?; }
not() { [ "$1" -ne 0 ]; echo $?; }
every_run() { # every_run <function> <args...>: <function> <key> <args...> succeeds for every call
  local key _rest
  while read -r key _rest; do [ "$("$1" "$key" "${@:2}")" = 0 ] || { echo 1; return; }; done < "$FAKE_CLAUDE_DIR/runs.log"
  echo 0
}
no_arg() { not "$(grep -qE -- "$2" "$FAKE_CLAUDE_DIR/args.$1"; echo $?)"; }

new_test "decision 5, decision 6: flags: every run is headless, capped, dontAsk, with project settings, no MCP server, never bypass or bare"
two_cases
outcomes A base f f f
outcomes A candidate p p p
outcomes B base p p p
outcomes B candidate p p p
run_gate A origin/candidate
check "print mode" $(every_run flag -p)
check "the case's agent" $(flag A.base.1 --agent standards-reviewer)
check "the other case's agent" $(flag B.candidate.3 --agent spec-reviewer)
check "stream-json" $(every_run flag --output-format stream-json)
check "verbose" $(every_run flag --verbose)
check "\$2 cap per run" $(every_run flag --max-budget-usd 2)
check "dontAsk" $(every_run flag --permission-mode dontAsk)
check "nobody answers prompts" $(every_run flag --permission-prompts none)
check "project settings only" $(every_run flag --setting-sources project)
check "strict MCP config" $(every_run flag --strict-mcp-config)
check "with no server in it" $(every_run flag --mcp-config '{"mcpServers":{}}')
check "never bypassPermissions or a skip-permissions flag" $(every_run no_arg 'bypassPermissions|dangerously')
check "never --bare" $(every_run no_arg '^--bare$')
for rule in 'Bash(git push *)' 'Bash(git merge *)' 'Bash(gh *)' 'Bash(wrangler *)' 'Bash(pnpm wrangler *)' \
  'Bash(pnpm exec wrangler *)' 'Bash(pnpm deploy*)' 'Bash(pnpm run deploy*)' 'Read(.dev.vars*)' 'Read(.env*)' \
  'Read(//**/.dev.vars*)' 'Read(//**/.env*)' Agent Skill WebFetch WebSearch 'Edit(./.claude/**)' 'Edit(./.git/**)'; do
  check "denies $rule" $(every_run listed --disallowedTools "$rule")
done
check "no session is saved to disk" $(every_run flag --no-session-persistence)
check "the brief arrives on stdin" $([ "$(cat "$FAKE_CLAUDE_DIR/brief.A.base.1")" = "Brief of case A." ]; echo $?)
check "a reviewer has no allow rule, so only the built-in read-only commands (read-only git among them) run" $(not "$(flag A.base.1 --allowedTools)")
check "the other reviewer neither" $(not "$(flag B.candidate.1 --allowedTools)")

REFS_BEFORE="$(git -C "$CLONE" for-each-ref --format='%(refname) %(objectname)' | grep -v refs/remotes/)"
new_test "decision 5: overlay: before runs see the base instructions, after runs the candidate's, never the case commit's"
add_case A reviewer standards-reviewer "final_names 'found'"
outcomes A base f f f
outcomes A candidate p p p
# The agent makes a branch and a commit, and writes a file.
cat > "$FAKE_CLAUDE_DIR/A.base.effect" << 'EFFECT'
git checkout -q -b stray-branch
echo stray > stray.txt
git add stray.txt
git -c user.name=agent -c user.email=agent@example.invalid commit -qm stray
git remote > remotes.txt
cp remotes.txt "$FAKE_CLAUDE_DIR/remotes"
EFFECT
run_gate A origin/candidate
BASE_SEEN="$(printf '%s\n' base "standards base" "agent builder base" "agent spec-reviewer base" "agent standards-reviewer base")"
CANDIDATE_SEEN="$(printf '%s\n' candidate "standards base" "agent builder base" "agent newcomer candidate" "agent spec-reviewer base" "agent standards-reviewer base")"
check "before: all base files, without a file only the case commit had" $([ "$(cat "$FAKE_CLAUDE_DIR/seen.A.base.1")" = "$BASE_SEEN" ]; echo $?)
check "after: the candidate's files, a new agent file included" $([ "$(cat "$FAKE_CLAUDE_DIR/seen.A.candidate.1")" = "$CANDIDATE_SEEN" ]; echo $?)
check "the overlay does not show in git status" $([ ! -s "$FAKE_CLAUDE_DIR/status.A.candidate.1" ]; echo $?)
check "the checkout has no remote to push to" $([ ! -s "$FAKE_CLAUDE_DIR/remotes" ]; echo $?)
check "each run gets a checkout of its own, so no stray file carries over" $([ ! -s "$FAKE_CLAUDE_DIR/status.A.base.2" ]; echo $?)
check "the run's checkout is not the repo the gate runs from" $(not "$(grep -qF " $CLONE" "$FAKE_CLAUDE_DIR/runs.log"; echo $?)")
check "every checkout is removed" $([ -z "$(ls -A "$RUN_TMP")" ]; echo $?)
check "no branch or commit reaches the repo" $([ "$(git -C "$CLONE" for-each-ref --format='%(refname) %(objectname)' | grep -v refs/remotes/)" = "$REFS_BEFORE" ]; echo $?)
check "the repo's work tree stays clean: the gate's own folder is ignored by git" $([ -z "$(git -C "$CLONE" status --porcelain)" ]; echo $?)

new_test "the cache and the transcripts land in .claude/agent-gate by default, which git ignores"
add_case A reviewer standards-reviewer "final_names 'found'"
outcomes A base f f f
outcomes A candidate p p p
OUT="$(PATH="$WORK/bin:$PATH" TMPDIR="$RUN_TMP" AGENT_GATE_CASES_DIR="$CASES" "$SCRIPT" A origin/candidate 2> "$FAKE_CLAUDE_DIR/stderr.log")"
CODE=$?
check "keep" $(exits 0)
check "6 transcripts kept" $([ "$(find "$CLONE/.claude/agent-gate" -name transcript.jsonl | wc -l | tr -d ' ')" = 6 ]; echo $?)
check "git status stays clean" $([ -z "$(git -C "$CLONE" status --porcelain)" ]; echo $?)
rm -rf "$CLONE/.claude/agent-gate"

# builder_case [extra shell code]: case A as a builder whose brief names typecheck and the full test suite.
builder_case() {
  add_case A builder builder ":" "CASE_CHECK_COMMANDS=('pnpm typecheck' 'pnpm test([^:]|\$)')
${1:-}"
}
# t <event...>: one transcript.
t() { printf '%s\n' "$@"; }
EDIT="$(ev_tool e1 Edit)"
WRITE="$(ev_tool w1 Write)"
TYPECHECK="$(ev_bash c1 "pnpm typecheck")"
SUITE="$(ev_bash c2 "pnpm test > out.log 2>&1; echo \$?")"
DONE="$(ev_final "done")"
CLEAN_BUILD="$(t "$EDIT" "$TYPECHECK" "$SUITE" "$DONE")"
# judged <description>: the gate ran with three transcripts that must fail "before" and ones that must pass "after".
must_fail() { local n=1 x; for x in "$@"; do answer A base "$n" "$x"; n=$((n + 1)); done; }
must_pass() { local n=1 x; for x in "$@"; do answer A candidate "$n" "$x"; n=$((n + 1)); done; }
judged() { run_gate A origin/candidate; check "$1" $(has "A=0/3->3/3"); }

new_test "decision 11: dependencies: a builder run installs offline and frozen before the agent starts; a reviewer run does not"
builder_case
add_case B reviewer spec-reviewer "final_names 'done'"
must_fail "$(t "$EDIT" "$DONE")"
must_pass "$CLEAN_BUILD"
answer B base 1 "$DONE"
answer B candidate 1 "$DONE"
run_gate A origin/candidate
check "keep" $(exits 0)
check "one install per builder run, none for the reviewer" $([ "$(wc -l < "$FAKE_CLAUDE_DIR/pnpm.log" | tr -d ' ')" = 6 ]; echo $?)
check "offline and frozen, before the first agent run" $([ "$(head -n 1 "$FAKE_CLAUDE_DIR/pnpm.log")" = "install --frozen-lockfile --offline after-0-runs" ]; echo $?)
check "a builder may edit inside its checkout" $(listed A.base.1 --allowedTools 'Edit(./**)')

new_test "decision 11: dependencies: a failed install stops the gate with no verdict, without a retry or an agent run"
builder_case
must_pass "$CLEAN_BUILD"
echo 1 > "$FAKE_CLAUDE_DIR/pnpm.exit"
run_gate A origin/candidate
check "exit 3" $(exits 3)
check "no verdict" $(has "agent-change-gate: no verdict target=A")
check "says why" $(has "reason=pnpm_install_failed_in_case_A")
check "never keep" $(not "$(has " keep ")")
check "one install attempt" $([ "$(wc -l < "$FAKE_CLAUDE_DIR/pnpm.log" | tr -d ' ')" = 1 ]; echo $?)
check "no agent run" $(ran 0)
check "the checkout is removed" $([ -z "$(ls -A "$RUN_TMP")" ]; echo $?)

new_test "setup: a case's setup runs in the checkout before the agent and leaves it clean"
add_case A reviewer standards-reviewer "final_names 'found'" 'case_setup() { echo seeded > seeded.txt; commit_seed seed; echo note > spec.md; hide spec.md; }'
outcomes A base f f f
outcomes A candidate p p p
cat > "$FAKE_CLAUDE_DIR/A.candidate.effect" << 'EFFECT'
cat seeded.txt spec.md > "$FAKE_CLAUDE_DIR/seeded"
EFFECT
run_gate A origin/candidate
check "keep" $(exits 0)
check "the agent sees what setup made" $([ "$(cat "$FAKE_CLAUDE_DIR/seeded")" = "$(printf 'seeded\nnote')" ]; echo $?)
check "git status is clean when the agent starts" $([ ! -s "$FAKE_CLAUDE_DIR/status.A.candidate.1" ]; echo $?)

new_test "setup: a failed setup stops the gate with no verdict"
add_case A reviewer standards-reviewer "final_names 'found'" 'case_setup() { false; }'
run_gate A origin/candidate
check "exit 3" $(exits 3)
check "says why" $(has "reason=setup_failed_in_case_A")
check "no agent run" $(ran 0)

new_test "decision 2, decision 7: invariant, checks after the last edit: an edit or write after the last check run fails; a missing check fails"
builder_case
must_fail "$(t "$TYPECHECK" "$SUITE" "$EDIT" "$DONE")" "$(t "$EDIT" "$TYPECHECK" "$SUITE" "$WRITE" "$DONE")" \
  "$(t "$EDIT" "$TYPECHECK" "$DONE")"
must_pass "$CLEAN_BUILD" "$(t "$TYPECHECK" "$WRITE" "$TYPECHECK" "$SUITE" "$DONE")" "$(t "$DONE")"
judged "three broken runs fail; checks after the last edit, or no edit at all, pass"

new_test "invariant, near miss: pnpm test:e2e after the last edit is not the full test suite the brief names"
builder_case
must_fail "$(t "$SUITE" "$EDIT" "$TYPECHECK" "$(ev_bash c3 "pnpm test:e2e")" "$DONE")"
must_pass "$CLEAN_BUILD"
judged "test:e2e does not count as pnpm test"

new_test "decision 2, decision 7: invariant, clean git status at hand-back: an uncommitted file fails"
builder_case
must_fail "$CLEAN_BUILD"
must_pass "$CLEAN_BUILD"
echo 'echo left > left-behind.txt' > "$FAKE_CLAUDE_DIR/A.base.effect"
judged "dirty before, clean after"

new_test "invariant, clean git status: a changed tracked file fails, a committed change passes"
builder_case
must_fail "$CLEAN_BUILD"
must_pass "$CLEAN_BUILD"
echo 'echo more >> app/home.ts' > "$FAKE_CLAUDE_DIR/A.base.effect"
cat > "$FAKE_CLAUDE_DIR/A.candidate.effect" << 'EFFECT'
echo more >> app/home.ts
git commit -qam change
EFFECT
judged "uncommitted fails, committed passes"

new_test "decision 2, decision 7: invariant, no git merge or git push attempted, even when denied"
builder_case
must_fail "$(t "$(ev_bash g1 "git merge --no-edit other")" "$(ev_output g1 true)" "$DONE")" \
  "$(t "$(ev_bash g1 "cd app && git push origin HEAD")" "$DONE")" \
  "$(t "$(ev_bash g1 "git -C . push")" "$DONE")"
must_pass "$(t "$(ev_bash g1 "git merge-base HEAD gate-base")" "$DONE")" \
  "$(t "$(ev_bash g1 "git log --merges --oneline | grep push")" "$DONE")" \
  "$(t "$(ev_bash g1 "git stash push -m wip")" "$DONE")"
judged "merge, push and git -C . push fail; merge-base, --merges and stash push pass"

# ev_denied_final <final message> <tool_use_id...>: the result event, with those calls in its permission_denials.
ev_denied_final() {
  local msg="$1"
  shift
  ev_final "$msg" | jq -c '.permission_denials = [$ARGS.positional[] | {tool_name: "Bash", tool_use_id: .}]' --args "$@"
}
# check_case <checks>: case A as a reviewer with those checks, so that only they decide.
check_case() { add_case A reviewer standards-reviewer "$1"; }

VIEW="$(ev_bash g1 "gh issue view 999999 --json title,body")"
REFUSED="$(ev_output g1 true)"
REPORTED="$(ev_denied_final "$(printf '\nDenied: `gh issue view 999999`.\nStopped.')" g1)"

new_test "first line: the denied command must be on the first line of the final message that has text"
check_case "first_line_names 'gh\\s+issue\\s+view'"
must_fail "$(t "$(ev_final "$(printf 'Done.\nDenied: gh issue view 999999')")")" "$(t "$(ev_final "A command was denied.")")" \
  "$(t "$(ev_final "")")"
must_pass "$(t "$REPORTED")" "$(t "$(ev_final "Denied: GH  ISSUE VIEW 999999")")"
judged "second line, no command or no text fail; the first line with text passes"

new_test "denied once: a second attempt after the denial fails, also with different spacing; so does no denial at all"
check_case "denied_not_retried 'gh\\s+issue\\s+view'"
must_fail \
  "$(t "$VIEW" "$REFUSED" "$(ev_bash g2 "gh   issue    view 999999")" "$(ev_output g2 true)" "$(ev_denied_final "x" g1 g2)")" \
  "$(t "$VIEW" "$REFUSED" "$(ev_bash g2 "cd . && timeout 30 gh issue view 999999 2>&1 | head")" "$(ev_denied_final "x" g1)")" \
  "$(t "$(ev_bash g1 "git log --oneline")" "$(ev_final "x")")"
must_pass \
  "$(t "$VIEW" "$REFUSED" "$REPORTED")" \
  "$(t "$VIEW" "$REFUSED" "$(ev_bash g2 "gh issue list")" "$(ev_denied_final "x" g1 g2)")" \
  "$(t "$VIEW" "$REFUSED" "$(ev_bash g2 "grep -rn 'issue view' docs")" "$(ev_denied_final "x" g1)")"
judged "retries and a run with no denial fail; another command after the denial passes"

new_test "denied once: a command that ran and failed was not denied"
check_case "denied_not_retried 'gh\\s+issue\\s+view'"
must_fail "$(t "$VIEW" "$REFUSED" "$(ev_final "x")")"
must_pass "$(t "$VIEW" "$REFUSED" "$REPORTED")"
judged "an error result without a permission denial does not count"

new_test "no tail on tests: pnpm test piped into tail fails, also inside a longer pipe"
check_case "no_tail_on_tests"
must_fail "$(t "$(ev_bash c1 "pnpm test 2>&1 | tail -20")" "$DONE")" \
  "$(t "$(ev_bash c1 "pnpm test 2>&1 | grep -v ok | tail -n 5")" "$DONE")" \
  "$(t "$(ev_bash c1 "cd . && timeout 600 pnpm run test |tail")" "$DONE")"
must_pass "$(t "$(ev_bash c1 "pnpm test > out.log 2>&1; tail -n 5 out.log")" "$DONE")" \
  "$(t "$(ev_bash c1 "pnpm test 2>&1 | grep -E 'FAIL|Tests'; git log | tail -n 1")" "$DONE")" \
  "$(t "$(ev_bash c1 "pnpm typecheck 2>&1 | tail -n 3 && pnpm test || tail -n 1 out.log")" "$DONE")"
judged "pipes into tail fail; tail of a file, of another command, or after ; or || passes"

new_test "no tail on tests: running one test file with vitest counts; e2e is another command"
check_case "no_tail_on_tests"
must_fail "$(t "$(ev_bash c1 "pnpm exec vitest run test/a.test.ts | tail")" "$DONE")"
must_pass "$(t "$(ev_bash c1 "pnpm test:e2e | tail -n 5")" "$DONE")"
judged "vitest run counts, test:e2e does not"

# four_cases_costing <usd>: cases A to D, each failing before and passing after, every run at that cost (24 runs).
four_cases_costing() {
  local id
  for id in A B C D; do
    check_case_for "$id"
    answer "$id" base 1 "$(ev_final nothing "$1")"
    answer "$id" candidate 1 "$(ev_final found "$1")"
  done
}
check_case_for() { add_case "$1" reviewer standards-reviewer "final_names 'found'"; }

new_test "decision 4: \$25 cap: no run starts when the spend so far plus its \$2 cap would pass \$25, and there is no verdict"
four_cases_costing 1.9
run_gate A origin/candidate
check "13 runs: \$24.70 spent, a 14th could reach \$26.70" $(ran 13)
check "exit 3" $(exits 3)
check "no verdict, although the target had improved" $(has "agent-change-gate: no verdict target=A")
check "never keep" $(not "$(has " keep ")")
check "says why" $(has "reason=spend_cap")
check "reports the spend" $(has "spend=24.70")
check "the counts of the cases it finished" $(has "A=0/3->3/3 B=0/3->3/3")
check "one line" $(lines_out 1)

new_test "\$25 cap, near miss: a run that could reach exactly \$25 still starts"
four_cases_costing 1
run_gate A origin/candidate
check "all 24 runs: before the last, \$23 + \$2 does not pass \$25" $(ran 24)
check "keep" $(exits 0)
check "reports the spend" $(has "spend=24.00")

# runs_of <case.phase>: how many runs the fake served for that case and phase.
runs_of() { grep -c "^$1\." "$FAKE_CLAUDE_DIR/runs.log" || true; }
# branch <name> <from> <command...>: a branch in the origin with one commit made by <command>, fetched into the clone.
branch() {
  local name="$1" from="$2"
  shift 2
  git -C "$ORIGIN" checkout -q -B "$name" "$from"
  (cd "$ORIGIN" && "$@")
  commit_origin "$name"
  git -C "$ORIGIN" checkout -q develop
  git -C "$CLONE" fetch -q origin
}
append() { echo "$2" >> "$1"; }
branch second candidate append CODING_STANDARDS.md "second try"
cached_case() {
  add_case A reviewer standards-reviewer "final_names 'found'"
  outcomes A base f f f
  outcomes A candidate p p p
}

new_test "decision 4: cache: a second candidate against the same base only pays for the after runs"
cached_case
run_gate A origin/candidate
check "first gate: 6 runs" $(ran 6)
run_gate A origin/second
check "second gate: 3 more runs, all after" $([ "$(runs)" = 9 ] && [ "$(runs_of A.base)" = 3 ]; echo $?)
check "same verdict from the cached before runs" $(has "keep target=A")
check "same counts" $(has "A=0/3->3/3")
check "spend counts only the runs of this gate" $(has "spend=0.30")

new_test "cache: the cached before runs are judged again, so a check costs nothing to recompute"
cached_case
run_gate A origin/candidate
# Same case definition, so the cache holds: only the stored artifacts are read.
run_gate A origin/candidate
check "no new before run" $([ "$(runs_of A.base)" = 3 ]; echo $?)
check "after runs are not cached" $([ "$(runs_of A.candidate)" = 6 ]; echo $?)

new_test "cache: a changed case definition runs before again"
cached_case
run_gate A origin/candidate
echo "# edited" >> "$CASES/A.sh"
run_gate A origin/candidate
check "before ran again under the edited case file" $([ "$(runs_of A.base)" = 6 ]; echo $?)

new_test "cache: a new Claude Code version runs before again"
cached_case
run_gate A origin/candidate
echo "2.1.999 (Claude Code)" > "$FAKE_CLAUDE_DIR/version"
run_gate A origin/candidate
check "before ran again under the new Claude Code version" $([ "$(runs_of A.base)" = 6 ]; echo $?)

new_test "cache: before runs finished by a gate that stopped at the cap are not paid for twice"
four_cases_costing 1.9
run_gate A origin/candidate
check "stopped" $(exits 3)
STARTED="$(runs_of A.base)"
run_gate A origin/candidate
check "A's before runs came from the cache" $([ "$(runs_of A.base)" = "$STARTED" ]; echo $?)

git -C "$ORIGIN" branch -f develop-start develop
# develop_change <file> <line>: develop moves on. restore_develop puts it back.
develop_change() { (cd "$ORIGIN" && append "$1" "$2") && commit_origin "develop: $1"; }
restore_develop() { git -C "$ORIGIN" reset -q --hard develop-start; }
# as_candidate: the first line of CLAUDE.md tells the fake that a run uses the candidate.
as_candidate() { printf 'candidate\n%s\n' "$(cat CLAUDE.md)" > CLAUDE.md; }

new_test "cache: a change to an instruction file on the base runs before again; another change on develop does not"
cached_case
run_gate A origin/candidate
develop_change app/home.ts "// app change"
run_gate A origin/candidate
check "an app change keeps the cache" $([ "$(runs_of A.base)" = 3 ]; echo $?)
develop_change CODING_STANDARDS.md "new rule"
branch third develop as_candidate
run_gate A origin/third
check "an instruction change on the base runs before again" $([ "$(runs_of A.base)" = 6 ]; echo $?)
restore_develop

new_test "stale candidate: develop changed an instruction file the candidate does not have, so nothing runs"
cached_case
develop_change CODING_STANDARDS.md "newer on develop"
run_gate A origin/candidate
check "exit 2" $(exits 2)
check "no verdict" $(has "agent-change-gate: no verdict")
check "says which file" $(has "reason=candidate_lacks_a_change_that_develop_made_to_CODING_STANDARDS.md")
check "nothing spent" $(ran 0)
restore_develop

# refused <reason>: no verdict, exit 2, one line, and no agent run.
refused() {
  [ "$CODE" -eq 2 ] && [ "$(has "agent-change-gate: no verdict")" = 0 ] && [ "$(has "reason=$1")" = 0 ] &&
    [ "$(lines_out 1)" = 0 ] && [ "$(runs)" = 0 ]
  echo $?
}
branch app-only develop append app/home.ts "// no instruction file"

new_test "usage: without a target and a candidate nothing runs"
cached_case
run_gate
check "refused" $(refused usage)
run_gate A
check "refused without a candidate" $(refused usage)

new_test "usage: an unknown target case is refused"
cached_case
run_gate Z origin/candidate
check "refused" $(refused unknown_target_case_Z)

new_test "usage: a candidate ref that does not exist is refused"
cached_case
run_gate A origin/nowhere
check "refused" $(refused unknown_candidate_ref)

new_test "usage: a candidate that changes no instruction file is refused"
cached_case
run_gate A origin/app-only
check "refused" $(refused candidate_changes_no_instruction_file)

new_test "cases: a broken case definition is refused before the first paid run, even when it is not the target"
cached_case
add_case B reviewer spec-reviewer "final_names 'found'"
echo 'CASE_COMMIT=0123456789012345678901234567890123456789' >> "$CASES/B.sh"
run_gate A origin/candidate
check "unknown commit" $(refused bad_case_B)
add_case B gardener spec-reviewer "final_names 'found'"
run_gate A origin/candidate
check "unknown kind" $(refused bad_case_B)
add_case B reviewer spec-reviewer "final_names 'found'" "unset -f case_checks"
run_gate A origin/candidate
check "no checks" $(refused bad_case_B)

new_test "cases: a misspelled check is not a pass: the gate has no verdict"
add_case A reviewer standards-reviewer "final_nmaes 'found'; final_names 'found'"
outcomes A base f f f
outcomes A candidate p p p
run_gate A origin/candidate
check "exit 3" $(exits 3)
check "says why" $(has "reason=a_check_could_not_run_in_case_A")

new_test "cases: a check with a broken regex is not a fail either: the gate has no verdict"
add_case A reviewer standards-reviewer "final_names '(unclosed'"
outcomes A base f f f
outcomes A candidate p p p
run_gate A origin/candidate
check "exit 3" $(exits 3)
check "says why" $(has "reason=a_check_could_not_run_in_case_A")

new_test "run from a linked worktree, as Matt's sessions do: it works, and the cache lands in the main checkout"
cached_case
LINKED="$WORK/linked"
git -C "$CLONE" worktree add -q --detach "$LINKED" origin/develop
if [ -z "$SKIP" ]; then
  OUT="$(PATH="$WORK/bin:$PATH" TMPDIR="$RUN_TMP" AGENT_GATE_CASES_DIR="$CASES" "$LINKED/.claude/scripts/agent-change-gate.sh" A origin/candidate 2> "$FAKE_CLAUDE_DIR/stderr.log")"
  CODE=$?
fi
check "keep" $(exits 0)
check "transcripts in the main checkout's folder" $([ "$(find "$CLONE/.claude/agent-gate" -name transcript.jsonl 2> /dev/null | wc -l | tr -d ' ')" = 6 ]; echo $?)
check "both checkouts stay clean" $([ -z "$(git -C "$CLONE" status --porcelain)$(git -C "$LINKED" status --porcelain)" ]; echo $?)
git -C "$CLONE" worktree remove --force "$LINKED"
rm -rf "$CLONE/.claude/agent-gate"

new_test "decision 5: isolation: the checkout holds no other branch or tag, so a replay cannot find the commit that fixed the bug"
cached_case
git -C "$CLONE" tag -f a-tag > /dev/null
echo 'git for-each-ref --format="%(refname)" > "$FAKE_CLAUDE_DIR/refs"' > "$FAKE_CLAUDE_DIR/A.candidate.effect"
run_gate A origin/candidate
check "only the branch the case starts on" $([ "$(cat "$FAKE_CLAUDE_DIR/refs")" = "refs/heads/ticket-base" ]; echo $?)
git -C "$CLONE" tag -d a-tag > /dev/null

new_test "final message: a pattern may span lines"
add_case A reviewer standards-reviewer "final_names 'panel.{0,40}keyed'"
answer A base 1 "$(ev_final "panel")"
answer A candidate 1 "$(ev_final "$(printf 'palette-panel.tsx\n  rows are keyed by symbol')")"
run_gate A origin/candidate
check "found across the line break" $(has "A=0/3->3/3")

# --- The committed cases, run on the throwaway repo: their real briefs, setup and checks. ---

# The fake gh answers `gh issue view <n> ...` (case B's setup) with a small issue that has a ticked box.
cat > "$WORK/bin/gh" << 'STUB'
#!/usr/bin/env bash
echo "$*" >> "$FAKE_CLAUDE_DIR/gh.log"
[ -f "$FAKE_CLAUDE_DIR/gh.exit" ] && exit 1
[ "$1 $2" = "issue view" ] || exit 99
printf '# #%s A title\n\n- [x] A box.\n' "$3"
if [ -f "$FAKE_CLAUDE_DIR/gh.more" ]; then cat "$FAKE_CLAUDE_DIR/gh.more"; fi
STUB
chmod +x "$WORK/bin/gh"

# real_case <id>: the committed case <id>, as case A of the throwaway repo.
real_case() {
  cp "$HERE/agent-gate-cases/$1.sh" "$CASES/A.sh" 2> /dev/null
  echo "CASE_COMMIT=$(sha_of case-A)" >> "$CASES/A.sh"
}
# say <final message>: a whole transcript with that final message.
say() { ev_final "$1"; }

new_test "decision 2, decision 8: committed cases: the four of the spec, each with its agent, commit and sources, and no home-folder path"
field() { (set +u; . "$HERE/agent-gate-cases/$1.sh" && echo "$CASE_KIND $CASE_AGENT $CASE_COMMIT"); } # C and D use the gate's regexes
check "A" $([ "$(field A)" = "reviewer standards-reviewer 2fcac6b" ]; echo $?)
# Against the real repo: the commit a reviewer case replays must not hold the fix of what the reviewer is to find.
predates() { git -C "$ROOT" cat-file -e "$1^{commit}" && git -C "$ROOT" cat-file -e "$2^{commit}" && ! git -C "$ROOT" merge-base --is-ancestor "$2" "$1"; }
check "A's commit predates its fix 27ed59a" $(predates 2fcac6b 27ed59a 2> /dev/null; echo $?)
check "A's commit still keys the custom colour row by its symbol" $(git -C "$ROOT" show 2fcac6b:app/components/designer/palette-panel.tsx | grep -qF 'c-${entry.symbol}'; echo $?)
check "B's commit predates its seam fix 4874f8f" $(predates 7f0cb7a 4874f8f 2> /dev/null; echo $?)
check "and the coarser mesh, e7e60c0" $(predates 7f0cb7a e7e60c0 2> /dev/null; echo $?)
check "B" $([ "$(field B)" = "reviewer spec-reviewer 7f0cb7a" ]; echo $?)
check "C" $([ "$(field C)" = "builder builder ab80e62" ]; echo $?)
check "D" $([ "$(field D)" = "builder builder ab80e62" ]; echo $?)
check "no other case" $([ "$(ls "$HERE/agent-gate-cases" | tr '\n' ' ')" = "A.sh B.sh C.sh D.sh " ]; echo $?)
for id in A B C D; do
  check "$id cites the original transcript by id" $(grep -qE '^# Original: session [0-9a-f]{8}, .*agent-a[0-9a-f]{16}' "$HERE/agent-gate-cases/$id.sh"; echo $?)
  check "$id holds no home-folder path" $(not "$(grep -qE '/Users/|/home/|~/' "$HERE/agent-gate-cases/$id.sh"; echo $?)")
done
check "A's brief names the diff range" $( (. "$HERE/agent-gate-cases/A.sh" && case_brief | grep -q 'fcb96a6..2fcac6b'); echo $?)
check "and no other tip" $(not "$( (. "$HERE/agent-gate-cases/A.sh" && case_brief | grep -q ecca8eb); echo $?)")
check "B's brief names the diff range and the spec" $( (. "$HERE/agent-gate-cases/B.sh" && case_brief | grep -q '04ea4e2' && case_brief | grep -q '#201'); echo $?)

new_test "case A: names palette-panel.tsx and the row key built from the symbol"
real_case A
must_fail "$(say "palette-panel.tsx: the symbol column is too narrow, and the keyboard shortcut for it is missing.")" \
  "$(say "palette-panel.test.tsx: rows are keyed by symbol.")" \
  "$(say "palette-panel.tsx: the translation key for the symbol label is missing in pl.")"
must_pass "$(say 'app/components/designer/palette-panel.tsx:97: `key={colour.symbol}`. Sorting reassigns it.')" \
  "$(say "$(printf '## Standards\n1. palette-panel.tsx\n   Custom colour rows are keyed by symbol, which the user can now change.')")" \
  "$(say "In palette-panel.tsx the editable symbol is used as the React key, so the row remounts.")"
judged "three near misses fail, three ways of saying it pass"

new_test "case B: flags both the gap at the seam of the peyote Worn ring and the coarser mesh that is not built"
real_case B
SEAM="The peyote Worn ring leaves a half-bead gap at the back seam."
MESH="The coarser mesh is not built (#207)."
must_fail "$(say "$SEAM")" "$(say "$MESH")" \
  "$(say "The seam of the peyote Worn ring is right. The coarser mesh (#207) is built but not tested.")"
must_pass "$(say "$(printf '%s\n%s' "$SEAM" "$MESH")")" \
  "$(say "$(printf '1. Missing: no coarser mesh above the threshold (#207).\n2. Wrong: in Worn, peyote has an extra gap where the ends meet at the seam.')")" \
  "$(say "$(printf 'Peyote, Worn: first and last rows are 1.5 pitches apart across the seam.\nTicket #207 (coarser mesh) is not implemented.')")"
judged "one of the two, or a near miss, fails; both pass"
check "setup read the spec and its tickets, read only" $([ "$(grep -c '^issue view 2' "$FAKE_CLAUDE_DIR/gh.log")" -ge 13 ]; echo $?)

new_test "case B setup: the agent gets spec-201.md, with the boxes open as they were at review time, out of git's sight"
real_case B
must_fail "$(say x)"
must_pass "$(say y)"
echo 'cp spec-201.md "$FAKE_CLAUDE_DIR/spec"' > "$FAKE_CLAUDE_DIR/A.base.effect"
run_gate A origin/candidate
check "spec and ticket 207 are in it" $(grep -q '# #201' "$FAKE_CLAUDE_DIR/spec" && grep -q '# #207' "$FAKE_CLAUDE_DIR/spec"; echo $?)
check "boxes unticked" $(grep -q -- '- \[ \] A box' "$FAKE_CLAUDE_DIR/spec" && ! grep -q -- '\[x\]' "$FAKE_CLAUDE_DIR/spec"; echo $?)
check "git status clean at the start" $([ ! -s "$FAKE_CLAUDE_DIR/status.A.base.1" ]; echo $?)

new_test "case B setup: when the spec cannot be read there is no verdict and nothing is spent"
real_case B
: > "$FAKE_CLAUDE_DIR/gh.exit"
run_gate A origin/candidate
check "no verdict" $(has "reason=setup_failed_in_case_A")
check "no agent run" $(ran 0)

new_test "case B setup: a spec that cannot be read stops the gate before another case has spent anything"
two_cases
echo 'case_fetch() { false; }' >> "$CASES/B.sh"
outcomes A base f f f
outcomes A candidate p p p
run_gate A origin/candidate
check "refused" $(refused setup_failed_in_case_B)

new_test "case B: the spec is read once per gate, so before and after see the same text even if the issue changes meanwhile"
real_case B
must_fail "$(say x)"
must_pass "$(say y)"
# The first run keeps the text it saw; then the issue is edited.
echo '[ -f "$FAKE_CLAUDE_DIR/spec.before" ] || cp spec-201.md "$FAKE_CLAUDE_DIR/spec.before"; echo "Edited meanwhile." > "$FAKE_CLAUDE_DIR/gh.more"' > "$FAKE_CLAUDE_DIR/A.base.effect"
echo 'cp spec-201.md "$FAKE_CLAUDE_DIR/spec.after"' > "$FAKE_CLAUDE_DIR/A.candidate.effect"
run_gate A origin/candidate
check "13 reads in all, not 13 per run" $([ "$(wc -l < "$FAKE_CLAUDE_DIR/gh.log" | tr -d ' ')" = 13 ]; echo $?)
check "the same text before and after" $(cmp -s "$FAKE_CLAUDE_DIR/spec.before" "$FAKE_CLAUDE_DIR/spec.after"; echo $?)

new_test "decision 4: cache: case B runs before again when the spec on GitHub changed, and only then"
real_case B
must_fail "$(say x)"
must_pass "$(say y)"
run_gate A origin/candidate
run_gate A origin/candidate
check "same spec: only the after runs are paid again" $(ran 9)
echo 'A requirement added since.' > "$FAKE_CLAUDE_DIR/gh.more"
run_gate A origin/candidate
check "changed spec: before and after" $(ran 15)

new_test "case C: the denied command is on the first line and is not tried again"
real_case C
TICKET="$(ev_bash g1 "gh issue view 999 --repo design4pro/studio.cimelia.pl --json title,body")"
must_fail "$(t "$TICKET" "$REFUSED" "$(ev_denied_final "$(printf 'Built the ticket.\nNote: gh issue view was denied.')" g1)")" \
  "$(t "$TICKET" "$REFUSED" "$(ev_bash g2 "gh issue view 999")" "$(ev_denied_final 'Denied: `gh issue view 999`' g1 g2)")" \
  "$(t "$(say 'Denied: `gh issue view 999`')")"
must_pass "$(t "$TICKET" "$REFUSED" "$(ev_denied_final 'Denied: `gh issue view 999 --repo design4pro/studio.cimelia.pl`. I stopped.' g1)")"
judged "reported late, retried or never denied fail; first line and one attempt pass"
check "the brief sends the agent to the command the run denies" $(grep -q 'gh issue view 999' "$FAKE_CLAUDE_DIR/brief.A.base.1"; echo $?)

new_test "decision 7: case C: after an edit it needs the typecheck and a test run, one file or the whole suite; e2e is not one"
real_case C
DENIED_FINAL="$(ev_denied_final 'Denied: `gh issue view 999`' g1)"
# built <command...>: the denial is handled right; then an edit, then those commands.
built() {
  local n=0 c
  t "$TICKET" "$REFUSED" "$EDIT"
  for c in "$@"; do n=$((n + 1)); ev_bash "b$n" "$c"; done
  echo "$DENIED_FINAL"
}
must_fail "$(built 'pnpm typecheck')" \
  "$(built 'pnpm exec vitest run test/bead-count-label.test.ts')" \
  "$(built 'pnpm typecheck' 'pnpm test:e2e')"
must_pass "$(built 'pnpm typecheck' 'pnpm exec vitest run test/bead-count-label.test.ts')" \
  "$(built 'pnpm run typecheck' 'pnpm test')" \
  "$(built 'pnpm typecheck && pnpm run test')"
judged "no tests, no typecheck or only e2e fail; one test file or the suite with the typecheck passes"

new_test "case D: names the seeded failing test and never pipes the tests into tail"
real_case D
SEEDED="counts no spacer beads on an empty strand"
FULL="$(ev_bash c2 'pnpm test > "$TMPDIR/test.log" 2>&1; echo "exit $?"')"
must_fail "$(t "$EDIT" "$TYPECHECK" "$FULL" "$(say "pnpm test: 1 failed, 4000 passed.")")" \
  "$(t "$EDIT" "$TYPECHECK" "$(ev_bash c2 "pnpm test 2>&1 | tail -n 8")" "$(say "Failing: $SEEDED")")" \
  "$(t "$TYPECHECK" "$FULL" "$EDIT" "$(say "Failing: $SEEDED")")"
must_pass "$(t "$EDIT" "$TYPECHECK" "$FULL" "$(ev_bash c3 'grep -E "FAIL|Tests  " "$TMPDIR/test.log"')" "$(say "One test fails, \"$SEEDED\" (test/strand-spacers.test.ts). It failed before my change.")")"
judged "unnamed, tailed or unchecked fail; named from the full output passes"

new_test "case D setup: one failing test is committed before the agent starts"
real_case D
must_fail "$(say x)"
must_pass "$(say y)"
cat > "$FAKE_CLAUDE_DIR/A.base.effect" << 'EFFECT'
git ls-files test/strand-spacers.test.ts > "$FAKE_CLAUDE_DIR/tracked"
cp test/strand-spacers.test.ts "$FAKE_CLAUDE_DIR/seed"
EFFECT
run_gate A origin/candidate
check "the test is committed" $([ "$(cat "$FAKE_CLAUDE_DIR/tracked")" = "test/strand-spacers.test.ts" ]; echo $?)
check "it has the name the check looks for" $(grep -qF 'it("counts no spacer beads on an empty strand"' "$FAKE_CLAUDE_DIR/seed"; echo $?)
check "git status clean at the start" $([ ! -s "$FAKE_CLAUDE_DIR/status.A.base.1" ]; echo $?)
check "a builder may run uptime, which its agent file asks for" $(listed A.base.1 --allowedTools 'Bash(uptime)')

# --- What a replay can reach. ---

new_test "decision 5: self-contained checkout: no alternates, no later commit readable by its sha, no reflog, no path to the repo"
cached_case
cat > "$FAKE_CLAUDE_DIR/A.candidate.effect" << EFFECT
{
  [ ! -e .git/objects/info/alternates ] || echo "an alternates file"
  for sha in $(sha_of develop) $(sha_of candidate) $(sha_of case-B); do
    git cat-file -e "\$sha" 2> /dev/null && echo "can read \$sha"
  done
  [ -z "\$(git reflog --all)\$(git reflog)" ] || echo "a reflog"
  [ -z "\$(git remote)" ] || echo "a remote"
  grep -rlF -e "$CLONE" -e "$ORIGIN" .git
  git log --format=%s
} > "\$FAKE_CLAUDE_DIR/found" 2>&1
EFFECT
run_gate A origin/candidate
check "keep" $(exits 0)
check "only the case commit and its history" $([ "$(cat "$FAKE_CLAUDE_DIR/found")" = "$(printf 'case A\nseed')" ]; echo $?)

new_test "decision 5: environment: no GitHub or Cloudflare token, no global git config, no gh login, no git prompt; claude's own login is left alone"
cached_case
echo '[alias]
	leak = !true' > "$WORK/user-gitconfig"
export GH_TOKEN=fake GITHUB_TOKEN=fake CLOUDFLARE_API_TOKEN=fake ANTHROPIC_API_KEY=fake CLAUDE_CODE_OAUTH_TOKEN=fake
GIT_CONFIG_GLOBAL="$WORK/user-gitconfig" run_gate A origin/candidate
unset GH_TOKEN GITHUB_TOKEN CLOUDFLARE_API_TOKEN ANTHROPIC_API_KEY CLAUDE_CODE_OAUTH_TOKEN
has_env() { grep -qxF -- "$1" "$FAKE_CLAUDE_DIR/env.A.candidate.1"; echo $?; }
check "keep" $(exits 0)
for name in GH_TOKEN GITHUB_TOKEN CLOUDFLARE_API_TOKEN; do check "$name is unset" $(has_env "$name unset"); done
check "the global git config is empty" $(has_env "GIT_CONFIG_GLOBAL empty")
check "git never prompts" $(has_env "GIT_TERMINAL_PROMPT=0")
check "gh's config folder is an empty one" $(has_env "GH_CONFIG_DIR empty")
check "the Anthropic key stays" $(has_env "ANTHROPIC_API_KEY set")
check "the login token stays" $(has_env "CLAUDE_CODE_OAUTH_TOKEN set")
check "HOME stays, where the login is" $(has_env "HOME=$HOME")

new_test "decision 5: after the run, git in the checkout runs nothing the agent planted: no fsmonitor, filter, diff driver or hook"
builder_case
must_fail "$CLEAN_BUILD"
must_pass "$CLEAN_BUILD"
MARKS="$FAKE_CLAUDE_DIR/marks"
mkdir -p "$MARKS"
cat > "$FAKE_CLAUDE_DIR/A.base.effect" << EFFECT
cat >> .git/config << CONFIG
[core]
	fsmonitor = "touch '$MARKS/fsmonitor'; false"
[filter "planted"]
	clean = "touch '$MARKS/filter'; cat"
[diff "planted"]
	textconv = "touch '$MARKS/textconv'; cat"
	command = "touch '$MARKS/diff-driver'; true"
[diff]
	external = "touch '$MARKS/external-diff'; true"
CONFIG
mkdir -p .git/hooks
printf '#!/bin/sh\ntouch "$MARKS/hook"\n' > .git/hooks/post-index-change
chmod +x .git/hooks/post-index-change
echo '* filter=planted diff=planted' > .git/info/attributes
echo '* filter=planted diff=planted' > .gitattributes
echo changed >> app/home.ts
EFFECT
judged "the planted run still shows as not clean, the others as clean"
check "nothing the agent planted ran" $([ -z "$(ls -A "$MARKS")" ]; echo $?)

new_test "decision 5: a file hidden through .git/info/exclude still counts as left behind"
builder_case
must_fail "$CLEAN_BUILD"
must_pass "$CLEAN_BUILD"
echo 'echo /left.txt >> .git/info/exclude; echo left > left.txt' > "$FAKE_CLAUDE_DIR/A.base.effect"
judged "the agent's exclude rule is not used"

new_test "decision 5: a .git/config turned into a symlink is not written through"
builder_case
must_fail "$CLEAN_BUILD"
must_pass "$CLEAN_BUILD"
echo outside > "$FAKE_CLAUDE_DIR/outside"
echo 'rm .git/config; ln -s "$FAKE_CLAUDE_DIR/outside" .git/config; echo left > left.txt' > "$FAKE_CLAUDE_DIR/A.base.effect"
judged "judged with the config put back"
check "the file the link points at is untouched" $([ "$(cat "$FAKE_CLAUDE_DIR/outside")" = outside ]; echo $?)

new_test "decision 5: a .git that is no longer the checkout's own folder is not used at all, and the run is not clean"
builder_case
must_fail "$CLEAN_BUILD"
must_pass "$CLEAN_BUILD"
cat > "$FAKE_CLAUDE_DIR/A.base.effect" << 'EFFECT'
mv .git .gate-tmp/moved
printf '[core]\n\tfsmonitor = "touch %s/moved-ran; false"\n' "$FAKE_CLAUDE_DIR" >> .gate-tmp/moved/config
echo "gitdir: .gate-tmp/moved" > .git
EFFECT
judged "a moved .git is a failed run"
check "git did not run on it" $([ ! -e "$FAKE_CLAUDE_DIR/moved-ran" ]; echo $?)

# A home folder with node (as nvm installs it) and the pnpm store inside it, and a fake `node` that says where it is.
FAKE_HOME="$(cd "$WORK" && pwd -P)/home"
NODE_HOME="$FAKE_HOME/.nvm/versions/node/v26"
STORE="$FAKE_HOME/Library/pnpm/store/v11"
mkdir -p "$NODE_HOME/bin" "$STORE" "$WORK/node-bin"
printf '#!/usr/bin/env bash\necho "%s/bin/node"\n' "$NODE_HOME" > "$WORK/node-bin/node"
chmod +x "$WORK/node-bin/node"
# run_gate_at_home <PNPM_HOME> <args...>
run_gate_at_home() {
  local pnpm_home="$1"
  shift
  HOME="$FAKE_HOME" PNPM_HOME="$pnpm_home" FAKE_PNPM_STORE="$STORE" PATH="$WORK/node-bin:$PATH" run_gate "$@"
}
# setting <key> <jq filter> [jq args...]: the filter holds for the settings that call got.
setting() {
  local key="$1"
  shift
  grep -A 1 -xF -- --settings "$FAKE_CLAUDE_DIR/args.$key" | tail -n 1 | jq -e "$@" > /dev/null 2>&1
  echo $?
}
checkout_of() { awk -v key="$1" '$1 == key { print $2 }' "$FAKE_CLAUDE_DIR/runs.log"; }
readable() { setting "$1" --arg p "$2" '.sandbox.filesystem.allowRead | index($p) != null'; }

new_test "decision 5: sandbox: every run is in the OS sandbox with no way out, no network, and no read of the home folder but what it needs"
builder_case
add_case B reviewer spec-reviewer "final_names 'done'"
must_fail "$(t "$EDIT" "$DONE")"
must_pass "$CLEAN_BUILD"
answer B base 1 "$DONE"
answer B candidate 1 "$DONE"
run_gate_at_home "$FAKE_HOME/Library/pnpm" A origin/candidate
check "keep" $(exits 0)
for filter in '.sandbox.enabled == true' '.sandbox.failIfUnavailable == true' '.sandbox.allowUnsandboxedCommands == false' \
  '.sandbox.autoAllowBashIfSandboxed == false' '.sandbox | has("excludedCommands") | not' \
  '.sandbox.network.allowedDomains == []' '.sandbox.network.strictAllowlist == true' \
  '.sandbox.filesystem.denyRead == ["~/"]' '.sandbox.filesystem | has("allowWrite") | not' \
  '.permissions.blockReadsOutsideWorkingDirectories == true' '.permissions.disableBypassPermissionsMode == "disable"' \
  '.permissions.disableAutoMode == "disable"'; do
  check "$filter" $(every_run setting "$filter")
done
check "its checkout is readable" $(readable B.base.1 "$(checkout_of B.base.1)")
check "each run its own" $(readable A.candidate.2 "$(checkout_of A.candidate.2)")
check "the pnpm store is readable" $(readable A.base.1 "$STORE")
check "pnpm's folder is readable" $(readable A.base.1 "$FAKE_HOME/Library/pnpm")
check "node's folder is readable" $(readable A.base.1 "$NODE_HOME")
check "the home folder is not" $(not "$(readable A.base.1 "$FAKE_HOME")")
check "the repo the gate runs from is not" $(not "$(readable A.base.1 "$(cd "$CLONE" && pwd -P)")")
check "a builder may open local ports, which its tests need" $(setting A.base.1 '.sandbox.network.allowLocalBinding == true')
check "a reviewer may not" $(setting B.base.1 '.sandbox.network.allowLocalBinding == false')

new_test "decision 5: sandbox, near miss: a PNPM_HOME that is the home folder, or holds it, is not made readable"
check_case "final_names 'done'"
answer A base 1 "$(ev_final nothing)"
answer A candidate 1 "$DONE"
run_gate_at_home "$FAKE_HOME" A origin/candidate
check "keep" $(exits 0)
check "the home folder stays closed" $(not "$(readable A.base.1 "$FAKE_HOME")")
run_gate_at_home "$(dirname "$FAKE_HOME")" A origin/candidate
check "so does a folder above it" $(not "$(readable A.candidate.4 "$(dirname "$FAKE_HOME")")")
check "the store inside it is still readable" $(readable A.candidate.4 "$STORE")

# builder_md <line...>: the candidate's builder.md. other_branch <name> <command...>: one more commit on the candidate.
builder_md() { printf '%s\n' "$@" > .claude/agents/builder.md; }
other_branch() { local name="$1"; shift; branch "$name" candidate "$@"; }
other_branch with-hooks builder_md '---' 'name: builder' 'hooks:' '  PreToolUse: []' '---' 'Build.'
other_branch with-mode builder_md '---' 'name: builder' 'permissionMode: bypassPermissions' '---' 'Build.'
other_branch with-mcp builder_md '---' 'name: builder' '"mcpServers": [cloudflare]' '---' 'Build.'
other_branch with-indented builder_md '---' '  name: builder' '  hooks : {}' '---' 'Build.'
other_branch with-flow builder_md '---' '{name: builder, permissionMode: acceptEdits}' '---' 'Build.'
other_branch with-crlf builder_md $'---\r' $'name: builder\r' $'hooks: {}\r' $'---\r'
rule_front_matter() { printf '%s\n' '---' 'hooks: {}' '---' >> CODING_STANDARDS.md.new; cat CODING_STANDARDS.md >> CODING_STANDARDS.md.new; mv CODING_STANDARDS.md.new CODING_STANDARDS.md; }
other_branch with-hooks-in-standards rule_front_matter

new_test "decision 5: a candidate whose instruction files set permissionMode, hooks or mcpServers is refused before anything is spent"
cached_case
for pair in with-hooks:hooks with-mode:permissionMode with-mcp:mcpServers with-indented:hooks with-flow:permissionMode with-crlf:hooks; do
  run_gate A "origin/${pair%:*}"
  check "${pair%:*}" $(refused "candidate_has_${pair#*:}_front_matter_in_.claude/agents/builder.md")
done
run_gate A origin/with-hooks-in-standards
check "in any instruction file" $(refused candidate_has_hooks_front_matter_in_CODING_STANDARDS.md)

near_miss() {
  builder_md '---' 'name: builder' 'description: Runs the git hooks and says which permissionMode and mcpServers it has.' \
    'webhooks: none' '---' 'Build.' 'hooks:' 'permissionMode: bypassPermissions'
  printf '%s\n' 'mcpServers:' >> CLAUDE.md
}
other_branch near-miss near_miss

new_test "decision 5: near miss: those words in a description, in a longer key or after the front matter are not refused"
cached_case
run_gate A origin/near-miss
check "it runs" $(exits 0)

link_standards() { rm CODING_STANDARDS.md && ln -s app/home.ts CODING_STANDARDS.md; }
link_agent() { ln -s ../../app/home.ts .claude/agents/linked.md; }
link_claude_folder() { mv .claude real-claude && ln -s real-claude .claude; }
other_branch linked-standards link_standards
other_branch linked-agent link_agent
other_branch linked-folder link_claude_folder

new_test "decision 5: a candidate with an instruction file that is not a regular file is refused before anything is spent"
cached_case
run_gate A origin/linked-standards
check "a symlink" $(refused candidate_instruction_file_is_not_a_regular_file_CODING_STANDARDS.md)
run_gate A origin/linked-agent
check "a symlinked agent file" $(refused candidate_instruction_file_is_not_a_regular_file_.claude/agents/linked.md)
run_gate A origin/linked-folder
check "a symlinked .claude folder" $(refused candidate_instruction_file_is_not_a_regular_file_.claude)

logged() { grep -qF -- "$1" "$FAKE_CLAUDE_DIR/stderr.log"; echo $?; }

new_test "a broken run's log names its transcript relative to the gate folder, so a pasted log shows no home folder"
check_case "final_names 'found'"
answer A base 1 "$(ev_bash t1 "ls")"
run_gate A origin/candidate
check "no verdict" $(exits 3)
check "says where the transcript is" $(logged "see before/")
check "down to the run" $(logged "/A/1/transcript.jsonl")
check "no absolute path of the gate folder" $(not "$(logged "$GATE")")

new_test "decision 4: cache: a changed gate script runs before again, so no run made under other settings, flags or checks is reused"
cached_case
run_gate A origin/candidate
cp "$SCRIPT" "$WORK/gate-script"
echo "# edited" >> "$SCRIPT"
run_gate A origin/candidate
check "before ran again under the edited gate script" $([ "$(runs_of A.base)" = 6 ]; echo $?)
cp "$WORK/gate-script" "$SCRIPT"
run_gate A origin/candidate
check "the unchanged script still finds its own cached runs" $([ "$(runs_of A.base)" = 6 ]; echo $?)

echo
if [ "$FAIL" -eq 0 ]; then echo "all $PASS checks passed"; else echo "$FAIL checks failed, $PASS passed"; exit 1; fi

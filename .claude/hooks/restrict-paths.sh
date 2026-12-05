#!/usr/bin/env bash
# PreToolUse hook for Edit/Write/MultiEdit/NotebookEdit.
# Usage: restrict-paths.sh <allowed-prefix> [<allowed-prefix> ...]
# Prefixes are relative to the repo root, e.g. "test/" or "CLAUDE.md".
# A write into a worktree at <parent of the repo>/.worktrees/<name>/X is
# checked as X. Blocks (exit 2) any write outside the allowed prefixes.
set -euo pipefail

root="${CLAUDE_PROJECT_DIR:-$(pwd)}"
worktrees="$(dirname "$root")/.worktrees"
input="$(cat)"
file="$(printf '%s' "$input" | jq -r '.tool_input.file_path // .tool_input.notebook_path // empty')"

[ -z "$file" ] && exit 0

case "$file" in
  /*) abs="$file" ;;
  *)  abs="$root/$file" ;;
esac

case "/$abs/" in
  */../*) echo "Blocked: paths with '..' are not allowed ($file)." >&2; exit 2 ;;
esac

case "$abs" in
  "$worktrees"/*/*) wt="${abs#"$worktrees"/}"; rel="${wt#*/}" ;;
  "$root"/*)        rel="${abs#"$root"/}" ;;
  *) echo "Blocked: $file is outside the project. This agent may only write to: $*" >&2; exit 2 ;;
esac

for prefix in "$@"; do
  case "$rel" in
    "$prefix"*) exit 0 ;;
  esac
done

echo "Blocked: this agent may only write to: $*. Got: $rel. Report the needed change to the chief instead." >&2
exit 2

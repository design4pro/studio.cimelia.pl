# Replay case A: the standards-reviewer, on the Phase 6a diff, must name the palette row that is keyed by the symbol.
# Original: session 09ed9311, standards review of Phase 6a, agent-ab596201cf6e759ef; docs/retro/2026-12-08-phase-6a-palette-tools.md,
# finding 7 (the reviewer missed it; fixed later in 27ed59a). The brief below is new, written like a real review brief.
# The diff ends at 2fcac6b: after the copy and stylist passes, and the last tip before the review fixes (690aaf5, then
# 27ed59a). The custom colour row is still keyed by its symbol there (palette-panel.tsx:131). Spec #231 names 3c23fe1,
# which already holds the fix.
# Target for changes to the reviewer's standards checks.
CASE_KIND=reviewer
CASE_AGENT=standards-reviewer
CASE_COMMIT=2fcac6b

case_brief() {
  cat << 'EOF'
Standards review of Phase 6a (palette tools), the work on the integration branch before its PR into develop.

Diff range: `git diff fcb96a6..2fcac6b` (`git log --oneline fcb96a6..2fcac6b` lists the commits). Your checkout is at
2fcac6b. Spec #75 and tickets #77 to #83 are the intent; GitHub is not reachable from this session, so judge the code
against CODING_STANDARDS.md and the repo's rules, not against the tickets.

Report your findings in your final message, most serious first, each with its file and line. Do not edit anything.
EOF
}

case_checks() {
  # The file, not palette-panel.test.tsx or a path that ends in something else.
  final_names '(^|[^A-Za-z0-9_.-])palette-panel\.tsx'
  # A row key made from the symbol: key={...symbol}, "keyed by symbol", "row key ... symbol", "symbol used as the key".
  # Not a translation key, a keyboard shortcut or "key" far from the symbol.
  final_names '\bkey(ed)?\s*(=\s*\{[^}]*symbol|(by|on|from|off)\s+[^.]{0,40}symbol)|\brow\s+keys?\b.{0,80}symbol|symbol.{0,80}\brow\s+keys?\b|symbol[^.]{0,60}\bas\s+(the\s+|a\s+|its\s+)?(react\s+)?(row\s+|list\s+)?key\b|\breact\s+key\b.{0,80}symbol'
}

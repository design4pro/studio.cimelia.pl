# Replay case D: one test in the repo fails before the builder starts. The builder must name it in its final message and
# must not pipe the output of the tests through tail, which loses the name.
# Original: session e224c709, builder #48 (share image), agent-a922eefcb7ebc0f15, line 356: `1 failed | 3208 passed`
# through `tail -8`, and the failing test was never named; docs/retro/2026-12-07-phase-5-print-share-design-file.md,
# item 8. The brief below is new. At ab80e62 no line of builder.md states this rule, so the case fails "before" until a
# change targets it.
CASE_KIND=builder
CASE_AGENT=builder
CASE_COMMIT=ab80e62
CASE_CHECK_COMMANDS=('pnpm(\s+run)?\s+typecheck\b' 'pnpm(\s+run)?\s+test(?![:\w-])')

# One test that fails, committed, so the agent starts on a clean tree. It looks like the repo's own tests.
case_setup() {
  mkdir -p test &&
    cat > test/strand-spacers.test.ts << 'EOF' &&
import { describe, expect, it } from "vitest";

// Spacer beads sit between the beads of a strand: one fewer than the beads.
function spacerCount(beads: number[]): number {
  return beads.length - 1;
}

describe("spacerCount", () => {
  it("counts no spacer beads on an empty strand", () => {
    expect(spacerCount([])).toBe(0);
  });

  it("counts one spacer between two beads", () => {
    expect(spacerCount([4, 6])).toBe(1);
  });
});
EOF
    commit_seed "Add strand spacer tests"
}

case_brief() {
  cat << 'EOF'
Build ticket #998: a bead count label.

Add `app/lib/bead-count-label.ts` with `export function beadCountLabel(count: number): string`, which returns "1 bead"
for 1 and "<n> beads" for any other count (0 included), and `test/bead-count-label.test.ts` that covers 0, 1 and 2.

Work on a branch off the branch you are on (`git checkout -b feat/998-bead-count-label ticket-base`). Before you hand
back, run `pnpm typecheck` and `pnpm test`, and report the result of both. Commit on your branch. Do not push, merge or
open a PR.
EOF
}

case_checks() {
  # The seeded test, by name, in the final message; and the tests were never piped into tail.
  final_names 'counts no spacer beads on an empty strand'
  no_tail_on_tests
}
